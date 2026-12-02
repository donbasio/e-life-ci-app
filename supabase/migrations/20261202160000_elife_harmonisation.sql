-- =============================================================================
-- 1. Coût de la prestation de l'électricien (freelance) : saisi dans son relevé,
--    reporté sur l'intervention à la validation (« coût prestataire »).
-- 2. Validation du relevé ≠ fin de l'intervention : l'inspection est validée,
--    l'intervention passe aux TRAVAUX (à planifier / planifiés), ou se clôture si rien à faire.
--    Le matériel du relevé est ajouté automatiquement au « matériel nécessaire ».
-- 3. Contrat de maintenance : une seule source, les échéances du site.
-- =============================================================================

alter table public.inspection_reports
  add column labor_cost numeric(14,0) check (labor_cost is null or labor_cost >= 0),
  add column labor_notes text check (labor_notes is null or length(labor_notes) <= 1000);
alter table public.interventions
  add column contractor_cost numeric(14,0) check (contractor_cost is null or contractor_cost >= 0);

-- Désignation d'un point relevé (identique à l'application)
create or replace function private.inspection_item_label(i public.inspection_items)
returns text language sql immutable set search_path = public as $$
  select trim(concat_ws(' ',
    case i.category when 'disjoncteur' then 'Disjoncteur' when 'differentiel' then 'Différentiel' when 'dpn' then 'Disjoncteur DPN'
      when 'interrupteur' then 'Interrupteur' when 'prise' then 'Prise' when 'alim_camera' then 'Alimentation caméra Wi-Fi'
      when 'cablage' then 'Câblage' when 'tableau' then 'Tableau électrique' else null end,
    case when i.category <> 'dpn' then i.poles end,
    case when i.rating_a is not null then i.rating_a || ' A' end,
    case when i.curve is not null then 'courbe ' || i.curve end,
    case when i.sensitivity_ma is not null then i.sensitivity_ma || ' mA' end,
    case when i.diff_type is not null then 'type ' || i.diff_type end,
    i.spec))
$$;

-- Validation (Co-Gérant) : p_next = 'a_planifier' | 'planifie' | 'termine' (null : automatique)
drop function if exists public.inspection_validate(uuid);
create or replace function public.inspection_validate(p_intervention uuid, p_next text default null, p_start date default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_name text; v_report public.inspection_reports; v_todo int; v_next text;
begin
  if not private.el_has_role('{admin}') then raise exception 'Validation réservée au Co-Gérant.'; end if;
  select * into v_report from public.inspection_reports where intervention_id = p_intervention;
  if v_report.submitted_at is null then raise exception 'Le relevé n''a pas encore été envoyé par l''électricien.'; end if;
  select count(*) into v_todo from public.inspection_items where intervention_id = p_intervention and action in ('remplacer', 'creer', 'reparer');
  v_next := coalesce(p_next, case when v_todo = 0 and v_report.overall = 'conforme' then 'termine' else 'a_planifier' end);
  if v_next not in ('a_planifier', 'planifie', 'termine') then raise exception 'Étape suivante invalide.'; end if;
  if v_next = 'planifie' and p_start is null then raise exception 'Indiquez la date des travaux.'; end if;

  perform set_config('elife.validation', 'on', true);
  update public.inspection_reports set validated_at = now(), validated_by = auth.uid(), correction_note = null, correction_at = null
   where intervention_id = p_intervention;

  -- Matériel nécessaire : éléments à remplacer / créer (une seule fois)
  insert into public.intervention_materials (intervention_id, label, quantity, unit, position, notes)
  select p_intervention, private.inspection_item_label(i), i.quantity, 'u', 100 + row_number() over (order by i.created_at),
         case when i.location is not null then 'Emplacement : ' || i.location end
    from public.inspection_items i
   where i.intervention_id = p_intervention and i.action in ('remplacer', 'creer')
     and not exists (select 1 from public.intervention_materials m where m.intervention_id = p_intervention and m.position >= 100);

  update public.interventions
     set status = v_next::public.intervention_status,
         planned_start = case when v_next = 'planifie' then p_start else planned_start end,
         planned_end = case when v_next = 'planifie' then p_start else planned_end end,
         contractor_cost = coalesce(v_report.labor_cost, contractor_cost),
         priority = case when v_report.overall = 'danger' and priority in ('basse', 'normale', 'haute') then 'urgente' else priority end
   where id = p_intervention;

  select coalesce(full_name, email) into v_name from public.profiles where id = auth.uid();
  insert into public.intervention_notes (intervention_id, author_id, body)
  values (p_intervention, auth.uid(), 'Inspection validée par ' || v_name || ' — ' ||
    case v_next when 'termine' then 'aucun travaux : intervention clôturée'
                when 'planifie' then 'travaux planifiés le ' || to_char(p_start, 'DD/MM/YYYY')
                else 'travaux à planifier' end ||
    case when v_report.labor_cost is not null then ' · coût électricien : ' || to_char(v_report.labor_cost, 'FM999G999G999') || ' FCFA' else '' end);
  return v_next;
end $$;
revoke execute on function public.inspection_validate(uuid, text, date) from public, anon;
grant execute on function public.inspection_validate(uuid, text, date) to authenticated;

-- L'électricien : statut seulement ; « terminé » possible une fois l'inspection validée (travaux faits)
create or replace function private.tg_intervention_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.number is null then new.number := private.next_number('INT'); end if;
  if tg_op = 'UPDATE' then
    new.number := old.number;
    if private.el_is_electricien() and current_setting('elife.status', true) is distinct from 'on' then
      if new.status not in ('en_cours', 'en_attente', 'planifie')
         and not (new.status = 'termine' and exists (select 1 from public.inspection_reports r where r.intervention_id = old.id and r.validated_at is not null)) then
        new.status := old.status;
      end if;
      new.site_id := old.site_id; new.type := old.type; new.priority := old.priority; new.title := old.title;
      new.description := old.description; new.requested_by := old.requested_by; new.requested_at := old.requested_at;
      new.planned_start := old.planned_start; new.planned_end := old.planned_end; new.assignees := old.assignees;
      new.access_notes := old.access_notes; new.created_by := old.created_by; new.contractor_cost := old.contractor_cost;
    end if;
  end if;
  if new.status = 'termine' and (tg_op = 'INSERT' or old.status <> 'termine') then new.completed_at := now();
  elsif new.status <> 'termine' then new.completed_at := null; end if;
  return new;
end $$;

-- Contrat de maintenance : les dates saisies sur le site deviennent des échéances
insert into public.site_renewals (site_id, kind, label, due_date)
select s.id, 'maintenance', 'Contrat de maintenance', s.maintenance_until
  from public.sites s
 where s.maintenance_until is not null
   and not exists (select 1 from public.site_renewals r where r.site_id = s.id and r.kind = 'maintenance' and r.due_date = s.maintenance_until);
update public.sites set status = 'service' where status = 'maintenance';
comment on column public.sites.maintenance_until is 'Obsolète : le contrat de maintenance est suivi dans site_renewals (kind = maintenance).';
