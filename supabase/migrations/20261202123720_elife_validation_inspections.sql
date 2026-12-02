-- =============================================================================
-- Validation des relevés d'inspection par le Co-Gérant
--   envoi par l'électricien  → intervention « en attente » (de validation)
--   l'électricien peut encore corriger tant que le relevé n'est pas validé
--   « Valider » (Co-Gérant)  → intervention terminée, relevé verrouillé
--   « Demander une correction » → relevé rouvert, motif transmis à l'électricien
-- =============================================================================
alter table public.inspection_reports
  add column validated_at timestamptz,
  add column validated_by uuid references public.profiles (id) on delete set null,
  add column correction_note text check (correction_note is null or length(correction_note) <= 1000),
  add column correction_at timestamptz;

-- Relevé modifiable par l'électricien tant qu'il n'est pas VALIDÉ (même après envoi)
create or replace function private.el_inspection_open(p_intervention uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.inspection_reports r where r.intervention_id = p_intervention and r.validated_at is not null)
$$;
drop policy "rapport: modification" on public.inspection_reports;
create policy "rapport: modification" on public.inspection_reports for update to authenticated
  using (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id) and validated_at is null))
  with check (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id)));

-- Envoi / renvoi : horodatage, statut « en attente de validation » ; seuls les RPC valident
create or replace function private.tg_inspection_report()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and current_setting('elife.validation', true) is distinct from 'on' then
    new.validated_at := old.validated_at; new.validated_by := old.validated_by;
    new.correction_note := old.correction_note; new.correction_at := old.correction_at;
  elsif tg_op = 'INSERT' then
    new.validated_at := null; new.validated_by := null; new.correction_note := null; new.correction_at := null;
  end if;
  if new.submitted_at is not null and (tg_op = 'INSERT' or old.submitted_at is null) then
    new.submitted_at := now();
    new.submitted_by := auth.uid();
  end if;
  return new;
end $$;

create or replace function private.tg_inspection_report_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.submitted_at is not null and (tg_op = 'INSERT' or old.submitted_at is null) then
    insert into public.intervention_notes (intervention_id, author_id, body)
    values (new.intervention_id, auth.uid(), 'Relevé d''inspection envoyé pour validation : ' ||
      (select count(*) from public.inspection_items where intervention_id = new.intervention_id) || ' point(s) relevé(s)' ||
      case new.overall when 'danger' then ' — DANGER signalé' when 'travaux_a_prevoir' then ' — travaux à prévoir' when 'conforme' then ' — installation conforme' else '' end);
    perform set_config('elife.status', 'on', true);
    update public.interventions set status = 'en_attente' where id = new.intervention_id and status not in ('en_attente', 'termine');
  end if;
  return new;
end $$;

-- L'électricien ne peut changer que le statut, et jamais en « terminé » (réservé à la validation)
create or replace function private.tg_intervention_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.number is null then new.number := private.next_number('INT'); end if;
  if tg_op = 'UPDATE' then
    new.number := old.number;
    if private.el_is_electricien() and current_setting('elife.status', true) is distinct from 'on' then
      if new.status not in ('en_cours', 'en_attente', 'planifie') then new.status := old.status; end if;
      new.site_id := old.site_id; new.type := old.type; new.priority := old.priority; new.title := old.title;
      new.description := old.description; new.requested_by := old.requested_by; new.requested_at := old.requested_at;
      new.planned_start := old.planned_start; new.planned_end := old.planned_end; new.assignees := old.assignees;
      new.access_notes := old.access_notes; new.created_by := old.created_by;
    end if;
  end if;
  if new.status = 'termine' and (tg_op = 'INSERT' or old.status <> 'termine') then new.completed_at := now();
  elsif new.status <> 'termine' then new.completed_at := null; end if;
  return new;
end $$;

-- Correction faite par l'électricien après l'envoi : une note (au plus une toutes les 15 min)
create or replace function private.tg_inspection_item_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_int uuid := coalesce(new.intervention_id, old.intervention_id);
begin
  if private.el_is_electricien()
     and exists (select 1 from public.inspection_reports r where r.intervention_id = v_int and r.submitted_at is not null and r.validated_at is null)
     and not exists (select 1 from public.intervention_notes n where n.intervention_id = v_int and n.body like 'Relevé corrigé%' and n.created_at > now() - interval '15 minutes') then
    insert into public.intervention_notes (intervention_id, author_id, body)
    values (v_int, auth.uid(), 'Relevé corrigé par l''électricien après l''envoi');
  end if;
  return coalesce(new, old);
end $$;
create trigger inspection_items_corrections after insert or update or delete on public.inspection_items
  for each row execute function private.tg_inspection_item_after();

-- Valider (Co-Gérant)
create or replace function public.inspection_validate(p_intervention uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if not private.el_has_role('{admin}') then raise exception 'Validation réservée au Co-Gérant.'; end if;
  if not exists (select 1 from public.inspection_reports where intervention_id = p_intervention and submitted_at is not null) then
    raise exception 'Le relevé n''a pas encore été envoyé par l''électricien.';
  end if;
  perform set_config('elife.validation', 'on', true);
  update public.inspection_reports set validated_at = now(), validated_by = auth.uid(), correction_note = null, correction_at = null
   where intervention_id = p_intervention;
  update public.interventions set status = 'termine' where id = p_intervention;
  select coalesce(full_name, email) into v_name from public.profiles where id = auth.uid();
  insert into public.intervention_notes (intervention_id, author_id, body) values (p_intervention, auth.uid(), 'Relevé d''inspection validé par ' || v_name);
end $$;

-- Demander une correction (Co-Gérant)
create or replace function public.inspection_request_correction(p_intervention uuid, p_message text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not private.el_has_role('{admin}') then raise exception 'Réservé au Co-Gérant.'; end if;
  if coalesce(trim(p_message), '') = '' then raise exception 'Indiquez ce qui doit être corrigé.'; end if;
  perform set_config('elife.validation', 'on', true);
  update public.inspection_reports set submitted_at = null, validated_at = null, validated_by = null,
         correction_note = left(trim(p_message), 1000), correction_at = now()
   where intervention_id = p_intervention;
  update public.interventions set status = 'en_cours' where id = p_intervention;
  insert into public.intervention_notes (intervention_id, author_id, body)
  values (p_intervention, auth.uid(), 'Correction demandée : ' || left(trim(p_message), 1000));
end $$;
revoke execute on function public.inspection_validate(uuid), public.inspection_request_correction(uuid, text) from public, anon;
grant execute on function public.inspection_validate(uuid), public.inspection_request_correction(uuid, text) to authenticated;
