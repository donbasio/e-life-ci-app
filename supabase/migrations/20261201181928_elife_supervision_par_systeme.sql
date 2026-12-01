-- =============================================================================
-- Supervision par système : sur un même site, Home Assistant, le Miniserver Loxone (ou un
-- autre système) sont suivis séparément, chacun avec sa clé et son état en ligne / hors ligne.
-- Les supervisions existantes sont rattachées à « Home Assistant ».
-- =============================================================================

-- 1. Une supervision = un système d'un site
alter table public.site_monitors
  add column id uuid not null default gen_random_uuid(),
  add column system text not null default 'home_assistant' check (system in ('home_assistant', 'loxone', 'tuya', 'autre')),
  add column label text check (label is null or length(label) <= 60);
alter table public.site_monitors drop constraint site_monitors_pkey;
alter table public.site_monitors add primary key (id);
alter table public.site_monitors add constraint site_monitors_site_system_key unique (site_id, system);
create index site_monitors_site_idx on public.site_monitors (site_id);

-- 2. État en direct par système
alter table public.site_live_status add column monitor_id uuid;
update public.site_live_status l set monitor_id = m.id from public.site_monitors m where m.site_id = l.site_id;
delete from public.site_live_status where monitor_id is null;
alter table public.site_live_status alter column monitor_id set not null;
alter table public.site_live_status drop constraint site_live_status_pkey;
alter table public.site_live_status add primary key (monitor_id);
alter table public.site_live_status add constraint site_live_status_monitor_fkey
  foreign key (monitor_id) references public.site_monitors (id) on delete cascade;
create index site_live_status_site_idx on public.site_live_status (site_id);

-- 3. Événements rattachés au système concerné
alter table public.site_events add column monitor_id uuid references public.site_monitors (id) on delete cascade;
update public.site_events e set monitor_id = m.id from public.site_monitors m where m.site_id = e.site_id;
create index site_events_monitor_idx on public.site_events (monitor_id);

-- 4. Droits de lecture / réglage sur les nouvelles colonnes (l'empreinte de la clé reste invisible)
grant select (id, system, label) on public.site_monitors to authenticated;
grant update (label) on public.site_monitors to authenticated;

-- 5. Libellé d'un système
create or replace function private.monitor_label(p_system text, p_label text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(trim(p_label), ''), case p_system
    when 'home_assistant' then 'Home Assistant' when 'loxone' then 'Miniserver Loxone'
    when 'tuya' then 'Passerelle Tuya' else 'Autre système' end)
$$;

-- 6. Recalcul d'état d'un système
drop function if exists private.monitor_refresh(uuid);
create or replace function private.monitor_refresh(p_monitor uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_open int;
begin
  select count(*) into v_open from public.site_events
   where monitor_id = p_monitor and severity = 'critique' and acknowledged_at is null;
  update public.site_live_status
     set open_alerts = v_open, updated_at = now(),
         state = case when state = 'alerte' then 'en_ligne' else state end
   where monitor_id = p_monitor;
end $$;

-- 7. Clé d'un système (création ou renouvellement ; affichée une seule fois)
drop function if exists public.monitor_issue_token(uuid);
create or replace function public.monitor_issue_token(p_site uuid, p_system text default 'home_assistant', p_label text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_token text; v_id uuid;
begin
  if not private.el_can_supervise() then raise exception 'Accès réservé au Co-Gérant et aux intégrateurs.'; end if;
  if not exists (select 1 from public.sites where id = p_site) then raise exception 'Site introuvable.'; end if;
  if p_system not in ('home_assistant', 'loxone', 'tuya', 'autre') then raise exception 'Système inconnu.'; end if;
  v_token := 'elife_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.site_monitors (site_id, system, label, token_hash, token_hint, token_rotated_at)
  values (p_site, p_system, nullif(trim(p_label), ''), encode(extensions.digest(v_token, 'sha256'), 'hex'), right(v_token, 4), now())
  on conflict (site_id, system) do update
     set token_hash = excluded.token_hash, token_hint = excluded.token_hint, token_rotated_at = now(), enabled = true,
         label = coalesce(excluded.label, public.site_monitors.label)
  returning id into v_id;
  insert into public.site_live_status (monitor_id, site_id) values (v_id, p_site) on conflict (monitor_id) do nothing;
  insert into public.audit_log (actor_id, action, entity, entity_id, summary, changes)
  values (auth.uid(), 'TOKEN', 'site_monitors', p_site, (select name from public.sites where id = p_site),
          jsonb_build_object('clé', 'nouvelle clé de supervision', 'système', private.monitor_label(p_system, p_label)));
  return v_token;
end $$;
revoke execute on function public.monitor_issue_token(uuid, text, text) from public, anon;
grant execute on function public.monitor_issue_token(uuid, text, text) to authenticated;

-- 8. Signal de vie d'un système (appelé uniquement par la fonction serveur « site-signal »)
create or replace function public.monitor_ingest(
  p_token text, p_type text, p_severity text default 'info', p_kind text default null,
  p_title text default null, p_detail jsonb default null, p_data jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.site_monitors;
  v_prev public.live_state;
  v_name text;
begin
  select * into m from public.site_monitors
   where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if m.id is null then return jsonb_build_object('ok', false, 'error', 'clé inconnue'); end if;
  if not m.enabled then return jsonb_build_object('ok', false, 'error', 'supervision désactivée'); end if;
  v_name := private.monitor_label(m.system, m.label);

  select state into v_prev from public.site_live_status where monitor_id = m.id for update;
  if v_prev is null then
    insert into public.site_live_status (monitor_id, site_id) values (m.id, m.site_id);
    v_prev := 'inconnu';
  end if;

  update public.site_live_status
     set last_seen_at = now(), updated_at = now(), data = '{}'::jsonb,
         state = 'en_ligne',
         state_since = case when state = 'en_ligne' then state_since else now() end
   where monitor_id = m.id;

  if v_prev = 'hors_ligne' then
    update public.site_events set acknowledged_at = now()
     where monitor_id = m.id and kind = 'offline' and acknowledged_at is null;
    insert into public.site_events (site_id, monitor_id, severity, kind, title, source)
    values (m.site_id, m.id, 'info', 'online', v_name || ' : retour en ligne', 'systeme');
  elsif v_prev = 'inconnu' then
    insert into public.site_events (site_id, monitor_id, severity, kind, title, source)
    values (m.site_id, m.id, 'info', 'online', v_name || ' : premier signal reçu, supervision active', 'systeme');
  end if;
  perform private.monitor_refresh(m.id);
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.monitor_ingest(text, text, text, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.monitor_ingest(text, text, text, text, text, jsonb, jsonb) to service_role;

-- 9. Acquittement (« vu »)
create or replace function public.monitor_ack(p_event bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_mon uuid;
begin
  if not private.el_can_supervise() then raise exception 'Accès réservé au Co-Gérant et aux intégrateurs.'; end if;
  update public.site_events set acknowledged_at = now(), acknowledged_by = auth.uid()
   where id = p_event and acknowledged_at is null returning monitor_id into v_mon;
  if v_mon is not null then perform private.monitor_refresh(v_mon); end if;
end $$;

-- 10. Balayage : système silencieux → hors ligne
create or replace function private.monitor_sweep()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in
    select s.monitor_id, s.site_id, s.last_seen_at, m.system, m.label from public.site_live_status s
    join public.site_monitors m on m.id = s.monitor_id
    where m.enabled and s.state in ('en_ligne', 'alerte')
      and s.last_seen_at < now() - make_interval(mins => m.offline_after_minutes)
    for update of s skip locked
  loop
    update public.site_live_status set state = 'hors_ligne', state_since = now(), updated_at = now() where monitor_id = r.monitor_id;
    insert into public.site_events (site_id, monitor_id, severity, kind, title, detail, source)
    values (r.site_id, r.monitor_id, 'critique', 'offline', private.monitor_label(r.system, r.label) || ' hors ligne : aucun signal reçu',
            jsonb_build_object('dernier_signal', r.last_seen_at), 'systeme');
    perform private.monitor_refresh(r.monitor_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- 11. Retrait d'un système : état et historique supprimés en cascade ; trace dans l'audit
create or replace function private.tg_monitor_removed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor_id, action, entity, entity_id, summary, changes)
  values (auth.uid(), 'DELETE', 'site_monitors', old.site_id, (select name from public.sites where id = old.site_id),
          jsonb_build_object('supervision retirée', private.monitor_label(old.system, old.label)));
  return old;
end $$;
