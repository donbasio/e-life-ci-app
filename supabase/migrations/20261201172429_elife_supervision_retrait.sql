-- Retrait de la supervision d'un site : son état et son historique sont effacés avec la clé.
create or replace function private.tg_monitor_removed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.site_live_status where site_id = old.site_id;
  delete from public.site_events where site_id = old.site_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, summary, changes)
  values (auth.uid(), 'DELETE', 'site_monitors', old.site_id,
          (select name from public.sites where id = old.site_id), jsonb_build_object('supervision', 'retirée'));
  return old;
end $$;
create trigger site_monitors_removed after delete on public.site_monitors
  for each row execute function private.tg_monitor_removed();
