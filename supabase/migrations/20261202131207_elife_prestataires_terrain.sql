-- =============================================================================
-- Prestataires de terrain : Électricien et Technicien réseau & vidéo.
-- Mêmes droits : uniquement les interventions qui leur sont attribuées, relevé à envoyer
-- pour validation, coût de leur prestation. (private.el_is_electricien = « prestataire de terrain »)
-- =============================================================================
create or replace function private.el_is_electricien()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(private.el_role() in ('electricien', 'technicien_reseau'), false)
$$;
comment on function private.el_is_electricien() is 'Prestataire de terrain : électricien ou technicien réseau & vidéo.';

-- Désignation des points relevés (électricité + réseau / vidéo)
create or replace function private.inspection_item_label(i public.inspection_items)
returns text language sql immutable set search_path = public as $$
  select trim(concat_ws(' ',
    case i.category::text when 'disjoncteur' then 'Disjoncteur' when 'differentiel' then 'Différentiel' when 'dpn' then 'Disjoncteur DPN'
      when 'interrupteur' then 'Interrupteur' when 'prise' then 'Prise' when 'alim_camera' then 'Alimentation caméra Wi-Fi'
      when 'cablage' then 'Câblage' when 'tableau' then 'Tableau électrique'
      when 'cable_reseau' then 'Câble réseau' when 'prise_rj45' then 'Prise RJ45' when 'camera' then 'Caméra'
      when 'switch' then 'Switch' when 'point_acces' then 'Point d''accès Wi-Fi' when 'nvr' then 'Enregistreur (NVR)'
      when 'baie' then 'Baie de brassage' else null end,
    case when i.category::text <> 'dpn' then i.poles end,
    case when i.rating_a is not null then i.rating_a || ' A' end,
    case when i.curve is not null then 'courbe ' || i.curve end,
    case when i.sensitivity_ma is not null then i.sensitivity_ma || ' mA' end,
    case when i.diff_type is not null then 'type ' || i.diff_type end,
    i.spec))
$$;

-- Notes neutres (électricien ou technicien)
create or replace function private.tg_inspection_item_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_int uuid := coalesce(new.intervention_id, old.intervention_id);
begin
  if private.el_is_electricien()
     and exists (select 1 from public.inspection_reports r where r.intervention_id = v_int and r.submitted_at is not null and r.validated_at is null)
     and not exists (select 1 from public.intervention_notes n where n.intervention_id = v_int and n.body like 'Relevé corrigé%' and n.created_at > now() - interval '15 minutes') then
    insert into public.intervention_notes (intervention_id, author_id, body)
    values (v_int, auth.uid(), 'Relevé corrigé par le prestataire après l''envoi');
  end if;
  return coalesce(new, old);
end $$;

create or replace function public.inspection_validate(p_intervention uuid, p_next text default null, p_start date default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_name text; v_report public.inspection_reports; v_todo int; v_next text;
begin
  if not private.el_has_role('{admin}') then raise exception 'Validation réservée au Co-Gérant.'; end if;
  select * into v_report from public.inspection_reports where intervention_id = p_intervention;
  if v_report.submitted_at is null then raise exception 'Le relevé n''a pas encore été envoyé par le prestataire.'; end if;
  select count(*) into v_todo from public.inspection_items where intervention_id = p_intervention and action in ('remplacer', 'creer', 'reparer');
  v_next := coalesce(p_next, case when v_todo = 0 and v_report.overall = 'conforme' then 'termine' else 'a_planifier' end);
  if v_next not in ('a_planifier', 'planifie', 'termine') then raise exception 'Étape suivante invalide.'; end if;
  if v_next = 'planifie' and p_start is null then raise exception 'Indiquez la date des travaux.'; end if;

  perform set_config('elife.validation', 'on', true);
  update public.inspection_reports set validated_at = now(), validated_by = auth.uid(), correction_note = null, correction_at = null
   where intervention_id = p_intervention;

  insert into public.intervention_materials (intervention_id, label, quantity, unit, position, notes)
  select p_intervention, private.inspection_item_label(i), i.quantity, case when i.category::text = 'cable_reseau' then 'm' else 'u' end,
         100 + row_number() over (order by i.created_at),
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
  values (p_intervention, auth.uid(), 'Relevé validé par ' || v_name || ' — ' ||
    case v_next when 'termine' then 'aucun travaux : intervention clôturée'
                when 'planifie' then 'travaux planifiés le ' || to_char(p_start, 'DD/MM/YYYY')
                else 'travaux à planifier' end ||
    case when v_report.labor_cost is not null then ' · coût prestataire : ' || to_char(v_report.labor_cost, 'FM999G999G999') || ' FCFA' else '' end);
  return v_next;
end $$;
