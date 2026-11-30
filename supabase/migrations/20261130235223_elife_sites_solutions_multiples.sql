-- Un site peut cumuler plusieurs solutions (ex. Loxone + Couverture Wi-Fi + Vidéosurveillance).
-- « solutions » fait foi ; « platform » reste synchronisée sur la première solution (compatibilité).
alter table public.sites add column solutions public.platform[];
update public.sites set solutions = array[platform];
alter table public.sites
  alter column solutions set not null,
  alter column solutions set default '{loxone}',
  add constraint sites_solutions_non_vide check (cardinality(solutions) >= 1);
create index sites_solutions_idx on public.sites using gin (solutions);

create or replace function private.tg_sites_solutions()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Ancien client (n'envoie que « platform ») : la solution unique suit
  if tg_op = 'UPDATE' and new.platform is distinct from old.platform and new.solutions is not distinct from old.solutions then
    new.solutions := array[new.platform];
  end if;
  if new.solutions is null or cardinality(new.solutions) = 0 then
    new.solutions := array[coalesce(new.platform, 'loxone')]::public.platform[];
  end if;
  -- sans doublon, ordre de saisie conservé
  new.solutions := array(select s from unnest(new.solutions) with ordinality u(s, i)
                         group by s order by min(i));
  new.platform := new.solutions[1];
  return new;
end $$;
create trigger sites_solutions before insert or update on public.sites
  for each row execute function private.tg_sites_solutions();

create or replace function public.global_search(q text)
returns table (kind text, id uuid, title text, subtitle text, site_id uuid, client_id uuid)
language sql stable security invoker set search_path = public as $$
  with t as (select '%' || trim(q) || '%' as p)
  (select 'client', c.id, c.name, coalesce(c.phone, c.email, ''), null::uuid, c.id
     from public.clients c, t where c.name ilike t.p or c.email ilike t.p or c.phone ilike t.p or c.ncc ilike t.p
     limit 8)
  union all
  (select 'site', s.id, s.name, c.name, s.id, c.id
     from public.sites s join public.clients c on c.id = s.client_id, t
    where s.name ilike t.p or s.address ilike t.p or array_to_string(s.solutions::text[], ' ') ilike t.p or c.name ilike t.p
    limit 8)
  union all
  (select distinct on (e.id) 'acces', e.id, e.title, s.name || ' · ' || c.name, s.id, c.id
     from public.vault_entries e
     join public.sites s on s.id = e.site_id
     join public.clients c on c.id = s.client_id
     left join public.vault_fields f on f.entry_id = e.id and not f.is_secret, t
    where e.title ilike t.p or e.category::text ilike t.p or e.platform_name ilike t.p
       or replace(e.category::text, '_', ' ') ilike t.p or f.value_text ilike t.p
       or s.name ilike t.p or c.name ilike t.p
    limit 12)
$$;

-- Tableau de bord : un site compte dans chacune de ses solutions
create or replace function public.dashboard_kpis()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_role    public.el_role := private.el_role();
  v_month   date := date_trunc('month', now() at time zone 'Africa/Abidjan')::date;
  v_next    date := (date_trunc('month', now() at time zone 'Africa/Abidjan') + interval '1 month')::date;
  v_finance boolean := v_role in ('admin', 'commercial');
begin
  if v_role is null then raise exception 'Accès refusé.'; end if;
  return jsonb_build_object(
    'month_revenue', case when v_finance then
        (select coalesce(sum(total_ttc), 0) from public.invoices where status = 'emise' and issue_date >= v_month and issue_date < v_next)
      - (select coalesce(sum(total_ttc), 0) from public.credit_notes where status = 'emis' and issue_date >= v_month and issue_date < v_next) end,
    'month_collected', case when v_finance then
        (select coalesce(sum(amount), 0) from public.payments where paid_at >= v_month and paid_at < v_next) end,
    'receivables', case when v_finance then
        (select coalesce(sum(total_ttc - amount_credited - amount_paid), 0) from public.invoices where status = 'emise') end,
    'overdue_invoices', case when v_finance then
        (select count(*) from public.invoices where status = 'emise' and payment_status <> 'paye' and due_date < current_date) end,
    'quotes_pending', case when v_finance then
        (select count(*) from public.quotes where status in ('brouillon', 'envoye', 'accepte')) end,
    'quotes_pending_amount', case when v_finance then
        (select coalesce(sum(total_ttc), 0) from public.quotes where status in ('envoye', 'accepte')) end,
    'sites_by_platform', (select coalesce(jsonb_object_agg(platform, n), '{}') from
        (select sol::text platform, count(*) n from public.sites, unnest(solutions) sol
          where status in ('chantier', 'service', 'maintenance') group by sol) x),
    'sites_by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from
        (select status::text, count(*) n from public.sites group by status) x),
    'renewals_due', (select count(*) from public.site_renewals where not done and due_date <= current_date + 30)
  );
end $$;
