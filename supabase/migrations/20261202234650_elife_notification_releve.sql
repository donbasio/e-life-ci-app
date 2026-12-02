-- =============================================================================
-- Notification email au Co-Gérant : un prestataire a envoyé son relevé (ou l'a renvoyé après
-- correction) et attend la validation.
-- =============================================================================

alter table public.notification_outbox drop constraint notification_outbox_kind_check;
alter table public.notification_outbox add constraint notification_outbox_kind_check
  check (kind in ('intervention_assigned', 'report_submitted'));

create or replace function private.tg_report_submitted()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := coalesce(auth.uid(), new.submitted_by);
begin
  if new.submitted_at is null or new.validated_at is not null then return new; end if;
  if tg_op = 'UPDATE' and old.submitted_at is not null then return new; end if;
  insert into public.notification_outbox (kind, recipient_id, intervention_id, actor_id)
  select 'report_submitted', p.id, new.intervention_id, v_actor
    from public.profiles p
   where p.role = 'admin' and p.is_active and p.id is distinct from v_actor;
  if found then perform private.notify_kick(); end if;
  return new;
end $$;
create trigger inspection_reports_submitted_notify after insert or update of submitted_at on public.inspection_reports
  for each row execute function private.tg_report_submitted();

-- La file renvoie désormais le type de notification et les informations du relevé
drop function if exists public.notify_claim(int);
create function public.notify_claim(p_limit int default 20)
returns table (id bigint, kind text, skip boolean, email text, full_name text, role text, number text, title text,
               type text, priority text, planned_start date, site_name text, address text, city text, actor_name text,
               intervention_id uuid, overall text, resubmitted boolean)
language sql security definer set search_path = '' as $$
  with c as (
    update public.notification_outbox o set attempts = attempts + 1
     where o.id in (select x.id from public.notification_outbox x
                     where x.sent_at is null and x.attempts < 5 and x.created_at > now() - interval '2 days'
                       and (x.attempts = 0 or x.created_at < now() - interval '1 minute')
                     order by x.id limit p_limit for update skip locked)
    returning o.*
  )
  select c.id, c.kind,
         (p.email is null or not p.is_active or i.id is null or i.status in ('termine', 'annule')
          or (c.kind = 'report_submitted' and (r.submitted_at is null or r.validated_at is not null))),
         p.email, p.full_name, p.role::text, i.number, i.title, i.type::text, i.priority::text, i.planned_start,
         s.name, s.address, s.city, a.full_name, i.id, r.overall::text, r.correction_at is not null
    from c
    join public.profiles p on p.id = c.recipient_id
    left join public.interventions i on i.id = c.intervention_id
    left join public.sites s on s.id = i.site_id
    left join public.profiles a on a.id = c.actor_id
    left join public.inspection_reports r on r.intervention_id = c.intervention_id;
$$;
revoke execute on function public.notify_claim(int) from public, anon, authenticated;
grant execute on function public.notify_claim(int) to service_role;
