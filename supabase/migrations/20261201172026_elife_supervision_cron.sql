-- Balayage chaque minute : un site silencieux depuis plus de « offline_after_minutes » passe hors ligne.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('elife-supervision-hors-ligne', '* * * * *', 'select private.monitor_sweep()');
  else
    raise notice 'pg_cron indisponible (base locale de test) : balayage non planifié';
  end if;
end $$;
