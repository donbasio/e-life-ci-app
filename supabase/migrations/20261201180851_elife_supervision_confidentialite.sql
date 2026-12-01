-- Confidentialité : la supervision se limite à « en ligne / hors ligne ».
-- Aucune donnée de la maison du client (température, consommation, alarmes…) n'est acceptée ni conservée.
create or replace function public.monitor_ingest(
  p_token text, p_type text, p_severity text default 'info', p_kind text default null,
  p_title text default null, p_detail jsonb default null, p_data jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.site_monitors;
  v_prev public.live_state;
begin
  select * into m from public.site_monitors
   where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if m.site_id is null then return jsonb_build_object('ok', false, 'error', 'clé inconnue'); end if;
  if not m.enabled then return jsonb_build_object('ok', false, 'error', 'supervision désactivée'); end if;
  -- p_type, p_severity, p_kind, p_title, p_detail et p_data sont volontairement ignorés :
  -- tout appel valide vaut simple signal de vie.

  select state into v_prev from public.site_live_status where site_id = m.site_id for update;
  if v_prev is null then
    insert into public.site_live_status (site_id) values (m.site_id);
    v_prev := 'inconnu';
  end if;

  update public.site_live_status
     set last_seen_at = now(), updated_at = now(), data = '{}'::jsonb,
         state = case when state = 'en_ligne' then state else 'en_ligne' end,
         state_since = case when state = 'en_ligne' then state_since else now() end
   where site_id = m.site_id;

  if v_prev = 'hors_ligne' then
    -- l'incident « hors ligne » est clos automatiquement au retour du signal
    update public.site_events set acknowledged_at = now()
     where site_id = m.site_id and kind = 'offline' and acknowledged_at is null;
    insert into public.site_events (site_id, severity, kind, title, source)
    values (m.site_id, 'info', 'online', 'Retour en ligne', 'systeme');
  elsif v_prev = 'inconnu' then
    insert into public.site_events (site_id, severity, kind, title, source)
    values (m.site_id, 'info', 'online', 'Premier signal reçu : supervision active', 'systeme');
  end if;
  perform private.monitor_refresh(m.site_id);
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.monitor_ingest(text, text, text, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.monitor_ingest(text, text, text, text, text, jsonb, jsonb) to service_role;

-- État : « hors ligne » tant que le site ne répond pas, « en ligne » dès son retour (plus d'état « alerte »)
create or replace function private.monitor_refresh(p_site uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_open int;
begin
  select count(*) into v_open from public.site_events
   where site_id = p_site and severity = 'critique' and acknowledged_at is null;
  update public.site_live_status
     set open_alerts = v_open, updated_at = now(),
         state = case when state = 'alerte' then 'en_ligne' else state end
   where site_id = p_site;
end $$;

-- Effacement de ce qui aurait déjà été reçu
update public.site_live_status set data = '{}'::jsonb, state = case when state = 'alerte' then 'en_ligne' else state end;
delete from public.site_events where source = 'site';
