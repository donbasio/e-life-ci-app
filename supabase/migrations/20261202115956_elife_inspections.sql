-- =============================================================================
-- Rôle « Électricien » + relevés d'inspection électrique + mot de passe temporaire
-- L'électricien voit UNIQUEMENT les interventions qui lui sont attribuées (et le site / client
-- correspondants, en lecture). Il y saisit le relevé d'inspection : appareillages à remplacer
-- ou à créer, caractéristiques, emplacement, photo, urgence.
-- =============================================================================

-- 0. Journal d'audit : jamais d'image ni de secret (photos d'inspection, avatars, chiffrés)
create or replace function private.tg_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_new     jsonb := to_jsonb(new);
  v_old     jsonb := to_jsonb(old);
  v_hidden  text[] := array['secret_cipher', 'token_cipher', 'token_hash', 'avatar', 'photo'];
  v_row     jsonb := coalesce(v_new, v_old) - array['secret_cipher', 'token_cipher', 'token_hash', 'avatar', 'photo'];
  v_action  text  := tg_op;
  v_changes jsonb;
  v_id      text  := v_row ->> 'id';
  v_summary text  := coalesce(v_row ->> 'number', v_row ->> 'name', v_row ->> 'title', v_row ->> 'label',
                              v_row ->> 'reference', v_row ->> 'email', v_row ->> 'file_name', v_row ->> 'key');
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value))
    into v_changes
    from jsonb_each(v_new - v_hidden) n
    join jsonb_each(v_old - v_hidden) o using (key)
    where n.value is distinct from o.value and n.key not in ('updated_at');
    if (v_new ->> 'avatar') is distinct from (v_old ->> 'avatar') or (v_new ->> 'photo') is distinct from (v_old ->> 'photo') then
      v_changes := coalesce(v_changes, '{}') || jsonb_build_object('photo',
        case when coalesce(v_new ->> 'avatar', v_new ->> 'photo') is null then 'retirée' else 'modifiée' end);
    end if;
    if v_changes is null then return new; end if;
    if v_changes ? 'status' then
      v_action := case
        when tg_table_name = 'invoices' and v_row ->> 'status' = 'emise' then 'ISSUE'
        when tg_table_name = 'credit_notes' and v_row ->> 'status' = 'emis' then 'ISSUE'
        else 'STATUS' end;
    end if;
  else
    v_changes := v_row;
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, summary, changes)
  values (auth.uid(), v_action, tg_table_name,
          case when v_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_id::uuid end,
          v_summary, v_changes);
  return coalesce(new, old);
end $$;

-- 1. L'équipe « bureau » (Co-Gérant, intégrateurs, commerciaux) garde ses accès ;
--    l'électricien n'est PAS membre de l'équipe bureau : il n'a que ses accès dédiés.
create or replace function private.el_is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(private.el_role() in ('admin', 'integrateur', 'commercial'), false)
$$;

-- Interventions attribuées à l'utilisateur connecté
create or replace function private.el_assigned(p_intervention uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.interventions i
                  where i.id = p_intervention and (select auth.uid()) = any (i.assignees))
$$;
create or replace function private.el_assigned_site(p_site uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.interventions i
                  where i.site_id = p_site and (select auth.uid()) = any (i.assignees) and i.status <> 'annule')
$$;
create or replace function private.el_is_electricien()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(private.el_role() = 'electricien', false)
$$;
grant execute on function private.el_assigned(uuid), private.el_assigned_site(uuid), private.el_is_electricien() to authenticated;

-- 2. Accès de l'électricien (lecture de ses chantiers, notes, statut)
create policy "électricien: profils" on public.profiles for select to authenticated using (private.el_is_electricien());
create policy "électricien: interventions" on public.interventions for select to authenticated
  using (private.el_is_electricien() and (select auth.uid()) = any (assignees));
create policy "électricien: statut" on public.interventions for update to authenticated
  using (private.el_is_electricien() and (select auth.uid()) = any (assignees))
  with check (private.el_is_electricien() and (select auth.uid()) = any (assignees));
create policy "électricien: sites" on public.sites for select to authenticated
  using (private.el_is_electricien() and private.el_assigned_site(id));
create policy "électricien: clients" on public.clients for select to authenticated
  using (private.el_is_electricien() and exists (select 1 from public.sites s where s.client_id = clients.id and private.el_assigned_site(s.id)));
create policy "électricien: contacts" on public.client_contacts for select to authenticated
  using (private.el_is_electricien() and exists (select 1 from public.sites s where s.client_id = client_contacts.client_id and private.el_assigned_site(s.id)));
create policy "électricien: matériel" on public.intervention_materials for select to authenticated
  using (private.el_is_electricien() and private.el_assigned(intervention_id));
create policy "électricien: notes" on public.intervention_notes for select to authenticated
  using (private.el_is_electricien() and private.el_assigned(intervention_id));
create policy "électricien: ajout de notes" on public.intervention_notes for insert to authenticated
  with check (private.el_is_electricien() and private.el_assigned(intervention_id) and author_id = (select auth.uid()));
create policy "électricien: catalogue" on public.catalog_items for select to authenticated using (private.el_is_electricien());

-- L'électricien ne peut changer QUE le statut de ses interventions
create or replace function private.tg_intervention_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.number is null then new.number := private.next_number('INT'); end if;
  if tg_op = 'UPDATE' then
    new.number := old.number;
    if private.el_is_electricien() then
      if new.status not in ('en_cours', 'en_attente', 'termine', 'planifie') then new.status := old.status; end if;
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

-- Note de statut : libellé de l'inspection
create or replace function private.tg_intervention_status_note()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into public.intervention_notes (intervention_id, author_id, body)
    values (new.id, auth.uid(), 'Statut : ' || case new.status
      when 'a_planifier' then 'à planifier' when 'planifie' then 'planifié' when 'en_cours' then 'en cours'
      when 'en_attente' then 'en attente' when 'termine' then 'terminé' else 'annulé' end);
  end if;
  return new;
end $$;

-- 3. Relevé d'inspection électrique
create type public.inspection_category as enum
  ('disjoncteur', 'differentiel', 'dpn', 'interrupteur', 'prise', 'alim_camera', 'cablage', 'tableau', 'autre');
create type public.inspection_action as enum ('remplacer', 'creer', 'reparer', 'controler');
create type public.inspection_urgency as enum ('normale', 'prioritaire', 'danger');
create type public.inspection_overall as enum ('conforme', 'travaux_a_prevoir', 'danger');

create table public.inspection_items (
  id               uuid primary key default gen_random_uuid(),
  intervention_id  uuid not null references public.interventions (id) on delete cascade,
  category         public.inspection_category not null,
  action           public.inspection_action not null default 'remplacer',
  poles            text check (poles is null or poles in ('1P', '1P+N', '2P', '3P', '3P+N', '4P')),
  rating_a         int check (rating_a is null or rating_a between 1 and 630),         -- calibre (A)
  sensitivity_ma   int check (sensitivity_ma is null or sensitivity_ma in (10, 30, 100, 300, 500)),
  curve            text check (curve is null or curve in ('B', 'C', 'D')),
  diff_type        text check (diff_type is null or diff_type in ('AC', 'A', 'F', 'Hpi', 'B')),
  spec             text check (spec is null or length(spec) <= 200),                     -- ex. « va-et-vient », « 12 V 2 A »
  location         text check (location is null or length(location) <= 120),            -- pièce, tableau, repère
  quantity         int not null default 1 check (quantity between 1 and 999),
  urgency          public.inspection_urgency not null default 'normale',
  notes            text check (notes is null or length(notes) <= 1000),
  photo            text check (photo is null or (photo like 'data:image/%;base64,%' and length(photo) < 450000)),
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index inspection_items_intervention_idx on public.inspection_items (intervention_id, created_at);
create trigger inspection_items_updated_at before update on public.inspection_items
  for each row execute function private.tg_set_updated_at();

create table public.inspection_reports (
  intervention_id  uuid primary key references public.interventions (id) on delete cascade,
  overall          public.inspection_overall,
  observations     text check (observations is null or length(observations) <= 4000),
  submitted_at     timestamptz,
  submitted_by     uuid references public.profiles (id) on delete set null,
  updated_at       timestamptz not null default now()
);

-- Relevé modifiable par l'électricien tant qu'il n'est pas envoyé ; l'équipe bureau toujours
create or replace function private.el_inspection_open(p_intervention uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.inspection_reports r where r.intervention_id = p_intervention and r.submitted_at is not null)
$$;
grant execute on function private.el_inspection_open(uuid) to authenticated;

alter table public.inspection_items enable row level security;
alter table public.inspection_reports enable row level security;
create policy "relevé: lecture" on public.inspection_items for select to authenticated
  using (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id)));
create policy "relevé: ajout" on public.inspection_items for insert to authenticated
  with check (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id) and private.el_inspection_open(intervention_id)));
create policy "relevé: modification" on public.inspection_items for update to authenticated
  using (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id) and private.el_inspection_open(intervention_id)))
  with check (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id) and private.el_inspection_open(intervention_id)));
create policy "relevé: suppression" on public.inspection_items for delete to authenticated
  using (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id) and private.el_inspection_open(intervention_id)));
create policy "rapport: lecture" on public.inspection_reports for select to authenticated
  using (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id)));
create policy "rapport: ajout" on public.inspection_reports for insert to authenticated
  with check (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id)));
create policy "rapport: modification" on public.inspection_reports for update to authenticated
  using (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id) and submitted_at is null))
  with check (private.el_is_member() or (private.el_is_electricien() and private.el_assigned(intervention_id)));
grant select, insert, update, delete on public.inspection_items to authenticated;
grant select, insert, update on public.inspection_reports to authenticated;
grant all on public.inspection_items, public.inspection_reports to service_role;

-- Envoi du relevé : date, auteur, note dans le fil, intervention terminée
create or replace function private.tg_inspection_report()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.submitted_at is not null and (tg_op = 'INSERT' or old.submitted_at is null) then
    new.submitted_at := now();
    new.submitted_by := auth.uid();
  end if;
  return new;
end $$;
create trigger inspection_reports_before before insert or update on public.inspection_reports
  for each row execute function private.tg_inspection_report();
create or replace function private.tg_inspection_report_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.submitted_at is not null and (tg_op = 'INSERT' or old.submitted_at is null) then
    insert into public.intervention_notes (intervention_id, author_id, body)
    values (new.intervention_id, auth.uid(), 'Relevé d''inspection envoyé : ' ||
      (select count(*) from public.inspection_items where intervention_id = new.intervention_id) || ' point(s) relevé(s)' ||
      case new.overall when 'danger' then ' — DANGER signalé' when 'travaux_a_prevoir' then ' — travaux à prévoir' when 'conforme' then ' — installation conforme' else '' end);
    update public.interventions set status = 'termine' where id = new.intervention_id and status <> 'termine';
  end if;
  return new;
end $$;
create trigger inspection_reports_after after insert or update on public.inspection_reports
  for each row execute function private.tg_inspection_report_after();

-- Audit (la photo n'est jamais copiée dans le journal : tg_audit retire les champs « photo »)
create trigger inspection_items_audit after insert or update or delete on public.inspection_items
  for each row execute function private.tg_audit();
create trigger inspection_reports_audit after insert or update or delete on public.inspection_reports
  for each row execute function private.tg_audit();

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.inspection_items, public.inspection_reports;
  end if;
end $$;

-- 4. Mot de passe temporaire : changement obligatoire à la première connexion
alter table public.profiles add column must_change_password boolean not null default false;
create or replace function private.tg_password_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    update public.profiles set must_change_password = false where id = new.id;
  end if;
  return new;
end $$;
create trigger on_auth_user_password_changed after update of encrypted_password on auth.users
  for each row execute function private.tg_password_changed();
