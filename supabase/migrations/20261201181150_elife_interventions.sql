-- =============================================================================
-- Chantiers & interventions (suivi hors temps réel, partagé par toute l'équipe)
-- Un chantier / une intervention par site : nouvelle installation, demande de modification
-- d'un client, maintenance, dépannage ou visite. Prévisions (dates, équipe), matériel à
-- préparer (avec son état) et journal de notes visible par tous.
-- =============================================================================

create type public.intervention_type as enum ('installation', 'modification', 'maintenance', 'depannage', 'visite');
create type public.intervention_status as enum ('a_planifier', 'planifie', 'en_cours', 'en_attente', 'termine', 'annule');
create type public.intervention_priority as enum ('basse', 'normale', 'haute', 'urgente');
create type public.material_status as enum ('a_prevoir', 'commande', 'en_stock', 'sur_site');

create table public.interventions (
  id               uuid primary key default gen_random_uuid(),
  number           text unique,                                   -- INT-2026-0001
  site_id          uuid not null references public.sites (id) on delete cascade,
  type             public.intervention_type not null default 'installation',
  status           public.intervention_status not null default 'a_planifier',
  priority         public.intervention_priority not null default 'normale',
  title            text not null check (length(trim(title)) between 2 and 160),
  description      text,                                          -- travaux prévus / demande du client
  requested_by     text,                                          -- qui a fait la demande (client, architecte…)
  requested_at     date not null default (now() at time zone 'Africa/Abidjan')::date,
  planned_start    date,
  planned_end      date,
  assignees        uuid[] not null default '{}',                  -- équipe prévue (profils)
  access_notes     text,                                          -- accès au site, horaires, contact sur place
  completed_at     timestamptz,
  created_by       uuid references public.profiles (id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (planned_end is null or planned_start is null or planned_end >= planned_start)
);
create index interventions_site_idx on public.interventions (site_id);
create index interventions_status_idx on public.interventions (status);
create index interventions_planned_idx on public.interventions (planned_start);
create trigger interventions_updated_at before update on public.interventions
  for each row execute function private.tg_set_updated_at();

create table public.intervention_materials (
  id               uuid primary key default gen_random_uuid(),
  intervention_id  uuid not null references public.interventions (id) on delete cascade,
  catalog_item_id  uuid references public.catalog_items (id) on delete set null,
  label            text not null check (length(trim(label)) between 1 and 200),
  quantity         numeric(10,2) not null default 1 check (quantity > 0),
  unit             text not null default 'u',
  status           public.material_status not null default 'a_prevoir',
  notes            text,
  position         int not null default 0,
  created_at       timestamptz not null default now()
);
create index intervention_materials_idx on public.intervention_materials (intervention_id, position);

create table public.intervention_notes (
  id               uuid primary key default gen_random_uuid(),
  intervention_id  uuid not null references public.interventions (id) on delete cascade,
  author_id        uuid references public.profiles (id) on delete set null default auth.uid(),
  body             text not null check (length(trim(body)) between 1 and 4000),
  created_at       timestamptz not null default now()
);
create index intervention_notes_idx on public.intervention_notes (intervention_id, created_at desc);

-- Numérotation INT-AAAA-NNNN, date de fin réelle, note automatique au changement de statut
create or replace function private.tg_intervention_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.number is null then new.number := private.next_number('INT'); end if;
  if tg_op = 'UPDATE' then new.number := old.number; end if;
  if new.status = 'termine' and (tg_op = 'INSERT' or old.status <> 'termine') then new.completed_at := now();
  elsif new.status <> 'termine' then new.completed_at := null; end if;
  return new;
end $$;
create trigger interventions_before before insert or update on public.interventions
  for each row execute function private.tg_intervention_before();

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
create trigger interventions_status_note after update on public.interventions
  for each row execute function private.tg_intervention_status_note();

-- -----------------------------------------------------------------------------
-- Droits : toute l'équipe lit, crée et met à jour ; suppression par le Co-Gérant.
-- Chacun peut supprimer ses propres notes ; le Co-Gérant toutes.
-- -----------------------------------------------------------------------------
alter table public.interventions enable row level security;
alter table public.intervention_materials enable row level security;
alter table public.intervention_notes enable row level security;

create policy "interventions: lecture" on public.interventions for select to authenticated using (private.el_is_member());
create policy "interventions: ajout" on public.interventions for insert to authenticated with check (private.el_is_member());
create policy "interventions: modification" on public.interventions for update to authenticated
  using (private.el_is_member()) with check (private.el_is_member());
create policy "interventions: suppression" on public.interventions for delete to authenticated using (private.el_has_role('{admin}'));

create policy "matériel: lecture" on public.intervention_materials for select to authenticated using (private.el_is_member());
create policy "matériel: ajout" on public.intervention_materials for insert to authenticated with check (private.el_is_member());
create policy "matériel: modification" on public.intervention_materials for update to authenticated
  using (private.el_is_member()) with check (private.el_is_member());
create policy "matériel: suppression" on public.intervention_materials for delete to authenticated using (private.el_is_member());

create policy "notes: lecture" on public.intervention_notes for select to authenticated using (private.el_is_member());
create policy "notes: ajout" on public.intervention_notes for insert to authenticated
  with check (private.el_is_member() and author_id = (select auth.uid()));
create policy "notes: suppression" on public.intervention_notes for delete to authenticated
  using (author_id = (select auth.uid()) or private.el_has_role('{admin}'));

grant select, insert, update, delete on public.interventions, public.intervention_materials to authenticated;
grant select, insert, delete on public.intervention_notes to authenticated;
grant all on public.interventions, public.intervention_materials, public.intervention_notes to service_role;

-- Journal d'audit
create trigger interventions_audit after insert or update or delete on public.interventions
  for each row execute function private.tg_audit();
create trigger intervention_materials_audit after insert or update or delete on public.intervention_materials
  for each row execute function private.tg_audit();

-- Mises à jour instantanées entre collègues
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.interventions, public.intervention_materials, public.intervention_notes;
  end if;
end $$;
