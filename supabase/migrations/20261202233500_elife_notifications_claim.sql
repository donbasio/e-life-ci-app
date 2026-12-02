-- La fonction « notify » n'a pas accès à la table des sites : la base prépare elle-même
-- les informations utiles à chaque email (sans les consignes d'accès ni le coffre-fort).
drop function if exists public.notify_claim(int);
create function public.notify_claim(p_limit int default 20)
returns table (id bigint, skip boolean, email text, full_name text, role text, number text, title text,
               type text, priority text, planned_start date, site_name text, address text, city text, actor_name text, intervention_id uuid)
language sql security definer set search_path = '' as $$
  with c as (
    update public.notification_outbox o set attempts = attempts + 1
     where o.id in (select x.id from public.notification_outbox x
                     where x.sent_at is null and x.attempts < 5 and x.created_at > now() - interval '2 days'
                       and (x.attempts = 0 or x.created_at < now() - interval '1 minute')
                     order by x.id limit p_limit for update skip locked)
    returning o.*
  )
  select c.id,
         (p.email is null or not p.is_active or i.id is null or i.status in ('termine', 'annule')),
         p.email, p.full_name, p.role::text, i.number, i.title, i.type::text, i.priority::text, i.planned_start,
         s.name, s.address, s.city, a.full_name, i.id
    from c
    join public.profiles p on p.id = c.recipient_id
    left join public.interventions i on i.id = c.intervention_id
    left join public.sites s on s.id = i.site_id
    left join public.profiles a on a.id = c.actor_id;
$$;
revoke execute on function public.notify_claim(int) from public, anon, authenticated;
grant execute on function public.notify_claim(int) to service_role;
