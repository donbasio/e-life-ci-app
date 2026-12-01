-- =============================================================================
-- Supervision des sites en temps réel
-- Principe : chaque installation (Loxone, Home Assistant…) ENVOIE ses signaux à E-LIFE
-- (signal de vie + événements) avec une clé propre au site. Aucun mot de passe client,
-- aucun port ouvert chez le client. Un site sans signal passe « hors ligne » automatiquement.
-- Visible : Co-Gérant et intégrateurs. Clés stockées uniquement sous forme d'empreinte SHA-256.
-- =============================================================================

create type public.live_state as enum ('inconnu', 'en_ligne', 'hors_ligne', 'alerte');
create type public.event_severity as enum ('info', 'avertissement', 'critique');

-- Configuration de la supervision d'un site
create table public.site_monitors (
  site_id                uuid primary key references public.sites (id) on delete cascade,
  enabled                boolean not null default true,
  token_hash             text unique,                 -- empreinte SHA-256 de la clé (jamais la clé)
  token_hint             text,                        -- 4 derniers caractères, pour reconnaître la clé
  heartbeat_minutes      int not null default 5 check (heartbeat_minutes between 1 and 60),
  offline_after_minutes  int not null default 15 check (offline_after_minutes between 3 and 1440),
  created_by             uuid references public.profiles (id) default auth.uid(),
  created_at             timestamptz not null default now(),
  token_rotated_at       timestamptz
);

-- État en direct (une ligne par site supervisé)
create table public.site_live_status (
  site_id        uuid primary key references public.sites (id) on delete cascade,
  state          public.live_state not null default 'inconnu',
  last_seen_at   timestamptz,
  state_since    timestamptz not null default now(),
  data           jsonb not null default '{}'::jsonb,  -- dernières valeurs envoyées (température, version…)
  open_alerts    int not null default 0,
  updated_at     timestamptz not null default now()
);

-- Événements (alarmes, coupures, retours en ligne…)
create table public.site_events (
  id               bigint generated always as identity primary key,
  site_id          uuid not null references public.sites (id) on delete cascade,
  occurred_at      timestamptz not null default now(),
  severity         public.event_severity not null default 'info',
  kind             text not null,                    -- 'online', 'offline', 'alarm', 'power', 'restart', 'custom'…
  title            text not null check (length(title) <= 160),
  detail           jsonb,
  source           text not null default 'site' check (source in ('site', 'systeme')),
  acknowledged_at  timestamptz,
  acknowledged_by  uuid references public.profiles (id) on delete set null
);
create index site_events_site_idx on public.site_events (site_id, occurred_at desc);
create index site_events_recent_idx on public.site_events (occurred_at desc);
create index site_events_open_idx on public.site_events (site_id) where severity = 'critique' and acknowledged_at is null;

-- -----------------------------------------------------------------------------
-- Droits d'accès
-- -----------------------------------------------------------------------------
create or replace function private.el_can_supervise()
returns boolean language sql stable security definer set search_path = public as $$
  select private.el_has_role('{admin,integrateur}')
$$;
grant execute on function private.el_can_supervise() to authenticated;

alter table public.site_monitors enable row level security;
alter table public.site_live_status enable row level security;
alter table public.site_events enable row level security;

create policy "supervision: lecture" on public.site_monitors for select to authenticated using (private.el_can_supervise());
create policy "supervision: réglages" on public.site_monitors for update to authenticated
  using (private.el_can_supervise()) with check (private.el_can_supervise());
create policy "supervision: retrait" on public.site_monitors for delete to authenticated using (private.el_has_role('{admin}'));
create policy "état: lecture" on public.site_live_status for select to authenticated using (private.el_can_supervise());
create policy "événements: lecture" on public.site_events for select to authenticated using (private.el_can_supervise());

-- L'empreinte de la clé n'est jamais lisible depuis l'application
grant select (site_id, enabled, token_hint, heartbeat_minutes, offline_after_minutes, created_by, created_at, token_rotated_at)
  on public.site_monitors to authenticated;
grant update (enabled, heartbeat_minutes, offline_after_minutes) on public.site_monitors to authenticated;
grant delete on public.site_monitors to authenticated;
grant select on public.site_live_status, public.site_events to authenticated;
grant all on public.site_monitors, public.site_live_status, public.site_events to service_role;

-- -----------------------------------------------------------------------------
-- État d'un site recalculé (alerte si alarme critique non acquittée)
-- -----------------------------------------------------------------------------
create or replace function private.monitor_refresh(p_site uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_open int; v_state public.live_state; v_new public.live_state;
begin
  select count(*) into v_open from public.site_events
   where site_id = p_site and severity = 'critique' and acknowledged_at is null;
  select state into v_state from public.site_live_status where site_id = p_site;
  if v_state is null then return; end if;
  v_new := case
    when v_state = 'hors_ligne' then 'hors_ligne'
    when v_open > 0 then 'alerte'
    when v_state = 'alerte' then 'en_ligne'
    else v_state end;
  update public.site_live_status
     set open_alerts = v_open, state = v_new, updated_at = now(),
         state_since = case when v_new is distinct from v_state then now() else state_since end
   where site_id = p_site;
end $$;

-- -----------------------------------------------------------------------------
-- Clé d'un site : création / renouvellement (affichée une seule fois)
-- -----------------------------------------------------------------------------
create or replace function public.monitor_issue_token(p_site uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  if not private.el_can_supervise() then raise exception 'Accès réservé au Co-Gérant et aux intégrateurs.'; end if;
  if not exists (select 1 from public.sites where id = p_site) then raise exception 'Site introuvable.'; end if;
  v_token := 'elife_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.site_monitors (site_id, token_hash, token_hint, token_rotated_at)
  values (p_site, encode(extensions.digest(v_token, 'sha256'), 'hex'), right(v_token, 4), now())
  on conflict (site_id) do update
     set token_hash = excluded.token_hash, token_hint = excluded.token_hint, token_rotated_at = now(), enabled = true;
  insert into public.site_live_status (site_id) values (p_site) on conflict (site_id) do nothing;
  insert into public.audit_log (actor_id, action, entity, entity_id, summary, changes)
  values (auth.uid(), 'TOKEN', 'site_monitors', p_site,
          (select name from public.sites where id = p_site), jsonb_build_object('clé', 'nouvelle clé de supervision'));
  return v_token;
end $$;
revoke execute on function public.monitor_issue_token(uuid) from public, anon;
grant execute on function public.monitor_issue_token(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Réception d'un signal (appelée UNIQUEMENT par la fonction serveur « site-signal »)
-- p_type : 'heartbeat' (signal de vie) ou 'event' (événement)
-- -----------------------------------------------------------------------------
create or replace function public.monitor_ingest(
  p_token text, p_type text, p_severity text default 'info', p_kind text default null,
  p_title text default null, p_detail jsonb default null, p_data jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.site_monitors;
  v_prev public.live_state;
  v_sev public.event_severity;
  v_recent int;
begin
  select * into m from public.site_monitors
   where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if m.site_id is null then return jsonb_build_object('ok', false, 'error', 'clé inconnue'); end if;
  if not m.enabled then return jsonb_build_object('ok', false, 'error', 'supervision désactivée'); end if;

  select state into v_prev from public.site_live_status where site_id = m.site_id for update;
  if v_prev is null then
    insert into public.site_live_status (site_id) values (m.site_id);
    v_prev := 'inconnu';
  end if;

  -- Le site parle : il est en ligne
  update public.site_live_status
     set last_seen_at = now(), updated_at = now(),
         data = case when p_data is not null and jsonb_typeof(p_data) = 'object' and length(p_data::text) <= 4000
                     then data || p_data else data end,
         state = case when state in ('inconnu', 'hors_ligne') then 'en_ligne' else state end,
         state_since = case when state in ('inconnu', 'hors_ligne') then now() else state_since end
   where site_id = m.site_id;
  if v_prev = 'hors_ligne' then
    insert into public.site_events (site_id, severity, kind, title, source)
    values (m.site_id, 'info', 'online', 'Retour en ligne', 'systeme');
  elsif v_prev = 'inconnu' then
    insert into public.site_events (site_id, severity, kind, title, source)
    values (m.site_id, 'info', 'online', 'Premier signal reçu : supervision active', 'systeme');
  end if;

  if p_type = 'event' then
    -- Anti-emballement : 30 événements par minute et par site au maximum
    select count(*) into v_recent from public.site_events
     where site_id = m.site_id and source = 'site' and occurred_at > now() - interval '1 minute';
    if v_recent >= 30 then return jsonb_build_object('ok', false, 'error', 'trop d''événements'); end if;
    v_sev := case lower(coalesce(p_severity, 'info'))
      when 'critique' then 'critique' when 'critical' then 'critique' when 'alarm' then 'critique'
      when 'avertissement' then 'avertissement' when 'warning' then 'avertissement'
      else 'info' end;
    insert into public.site_events (site_id, severity, kind, title, detail)
    values (m.site_id, v_sev, left(coalesce(nullif(trim(p_kind), ''), 'custom'), 40),
            left(coalesce(nullif(trim(p_title), ''), 'Événement'), 160),
            case when p_detail is not null and length(p_detail::text) <= 4000 then p_detail end);
  end if;

  perform private.monitor_refresh(m.site_id);
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.monitor_ingest(text, text, text, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.monitor_ingest(text, text, text, text, text, jsonb, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- Acquittement d'une alarme
-- -----------------------------------------------------------------------------
create or replace function public.monitor_ack(p_event bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_site uuid;
begin
  if not private.el_can_supervise() then raise exception 'Accès réservé au Co-Gérant et aux intégrateurs.'; end if;
  update public.site_events set acknowledged_at = now(), acknowledged_by = auth.uid()
   where id = p_event and acknowledged_at is null returning site_id into v_site;
  if v_site is not null then perform private.monitor_refresh(v_site); end if;
end $$;
revoke execute on function public.monitor_ack(bigint) from public, anon;
grant execute on function public.monitor_ack(bigint) to authenticated;

-- -----------------------------------------------------------------------------
-- Balayage : sites silencieux → « hors ligne » (appelé chaque minute par pg_cron)
-- -----------------------------------------------------------------------------
create or replace function private.monitor_sweep()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in
    select s.site_id, s.last_seen_at from public.site_live_status s
    join public.site_monitors m on m.site_id = s.site_id
    where m.enabled and s.state in ('en_ligne', 'alerte')
      and s.last_seen_at < now() - make_interval(mins => m.offline_after_minutes)
    for update of s skip locked
  loop
    update public.site_live_status set state = 'hors_ligne', state_since = now(), updated_at = now() where site_id = r.site_id;
    insert into public.site_events (site_id, severity, kind, title, detail, source)
    values (r.site_id, 'critique', 'offline', 'Site hors ligne : aucun signal reçu',
            jsonb_build_object('dernier_signal', r.last_seen_at), 'systeme');
    perform private.monitor_refresh(r.site_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Temps réel : l'application reçoit immédiatement les changements (RLS appliquée)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.site_live_status, public.site_events;
  end if;
end $$;

-- (Pas de trigger d'audit générique sur site_monitors : il copierait l'empreinte de la clé.
--  La création / le renouvellement de clé est tracé par monitor_issue_token.)
