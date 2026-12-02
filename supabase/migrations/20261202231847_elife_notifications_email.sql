-- =============================================================================
-- Notifications par email : un intervenant reçoit un email lorsqu'une intervention lui est
-- attribuée (création ou ajout dans « Attribuer à »). Les emails sont mis en file d'attente
-- (notification_outbox) puis envoyés par la fonction serveur « notify » (SMTP support@e-life.ci).
-- La file n'est lisible que par le Co-Gérant ; le contenu de l'email est construit côté serveur.
-- =============================================================================

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net; end if;
end $$;

create table public.notification_outbox (
  id               bigint generated always as identity primary key,
  kind             text not null check (kind in ('intervention_assigned')),
  recipient_id     uuid not null references public.profiles (id) on delete cascade,
  intervention_id  uuid references public.interventions (id) on delete cascade,
  actor_id         uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  sent_at          timestamptz,
  attempts         int not null default 0,
  last_error       text
);
create index notification_outbox_pending_idx on public.notification_outbox (created_at) where sent_at is null;
alter table public.notification_outbox enable row level security;
create policy "notifications: lecture Co-Gérant" on public.notification_outbox for select to authenticated using (private.el_has_role('{admin}'));
grant select on public.notification_outbox to authenticated;
grant all on public.notification_outbox to service_role;

-- Réveille la fonction d'envoi (sans données : elle relit la file elle-même)
create or replace function private.notify_kick()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from pg_namespace where nspname = 'net') then
    execute $q$select net.http_post(url := 'https://tpfuiebqlitelvmhpaqv.supabase.co/functions/v1/notify',
                                    body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb,
                                    timeout_milliseconds := 10000)$q$;
  end if;
exception when others then
  null;  -- l'envoi sera repris par la tâche planifiée
end $$;

-- Nouvelles personnes attribuées → une notification chacune (pas à soi-même, comptes actifs)
create or replace function private.tg_intervention_assigned()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_new uuid[];
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(a), '{}') into v_new from unnest(new.assignees) a where not (a = any (coalesce(old.assignees, '{}')));
  else
    v_new := coalesce(new.assignees, '{}');
  end if;
  if new.status in ('termine', 'annule') or cardinality(v_new) = 0 then return new; end if;
  insert into public.notification_outbox (kind, recipient_id, intervention_id, actor_id)
  select 'intervention_assigned', p.id, new.id, auth.uid()
    from public.profiles p
   where p.id = any (v_new) and p.is_active and p.id is distinct from auth.uid();
  if found then perform private.notify_kick(); end if;
  return new;
end $$;
create trigger interventions_assigned_notify after insert or update of assignees on public.interventions
  for each row execute function private.tg_intervention_assigned();

-- Reprise des envois en échec / non partis (toutes les 5 minutes, 5 tentatives maximum)
create or replace function private.notify_retry()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.notification_outbox where sent_at is null and attempts < 5 and created_at > now() - interval '2 days') then
    perform private.notify_kick();
  end if;
end $$;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('elife-notifications-email', '*/5 * * * *', 'select private.notify_retry()');
  end if;
end $$;

-- Réservation d'un lot à envoyer (fonction serveur « notify » uniquement)
create or replace function public.notify_claim(p_limit int default 20)
returns setof public.notification_outbox language sql security definer set search_path = '' as $$
  update public.notification_outbox o set attempts = attempts + 1
   where o.id in (select id from public.notification_outbox
                   where sent_at is null and attempts < 5 and created_at > now() - interval '2 days'
                     and (attempts = 0 or created_at < now() - interval '1 minute')
                   order by id limit p_limit for update skip locked)
  returning o.*;
$$;
revoke execute on function public.notify_claim(int) from public, anon, authenticated;
grant execute on function public.notify_claim(int) to service_role;
