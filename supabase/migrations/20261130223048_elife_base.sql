-- =============================================================================
-- E-LIFE CÔTE D'IVOIRE — Socle : profils / rôles, schéma privé, journal d'audit
-- Projet Supabase dédié « E-LIFE APP ». Montants en FCFA (XOF), documents en TTC.
-- =============================================================================
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke truncate, trigger, references on tables from authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, public;

-- admin : Co-Gérant ; integrateur : Intégrateur / Technicien domotique ; commercial : Commercial / Facturation
create type public.el_role        as enum ('admin', 'integrateur', 'commercial');
create type public.payment_status as enum ('impaye', 'partiel', 'paye');
create type public.payment_method as enum ('especes', 'mobile_money', 'virement', 'cheque', 'carte');

create or replace function private.tg_set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null,
  full_name     text not null default '',
  phone         text,
  role          public.el_role not null default 'commercial',
  vault_access  boolean not null default false,   -- intégrateur autorisé au coffre-fort
  is_active     boolean not null default true,
  color         text not null default '#00546E',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.tg_set_updated_at();

-- Rôle lu dans app_metadata (posé par l'Edge Function admin-users), jamais dans user_metadata
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''),
          coalesce((new.raw_app_meta_data ->> 'role')::public.el_role, 'commercial'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function private.el_role()
returns public.el_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;
create or replace function private.el_has_role(roles public.el_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(private.el_role() = any (roles), false)
$$;
create or replace function private.el_is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select private.el_role() is not null
$$;
-- Coffre-fort : Co-Gérant, ou intégrateur explicitement autorisé ; jamais le commercial
create or replace function private.el_can_vault()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active
                 and (role = 'admin' or (role = 'integrateur' and vault_access)))
$$;
grant execute on function private.el_role(), private.el_has_role(public.el_role[]),
  private.el_is_member(), private.el_can_vault() to authenticated;

alter table public.profiles enable row level security;
create policy "profils: lecture" on public.profiles
  for select to authenticated using (private.el_is_member() or id = (select auth.uid()));
create policy "profils: gestion admin" on public.profiles
  for update to authenticated using (private.el_has_role('{admin}')) with check (private.el_has_role('{admin}'));
grant select, update on public.profiles to authenticated;
grant select, update on public.profiles to service_role;

-- -----------------------------------------------------------------------------
-- Journal d'audit : connexions, modifications, opérations financières
-- -----------------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id) on delete set null,
  action      text not null,
  entity      text not null,
  entity_id   uuid,
  summary     text,
  changes     jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);
create index audit_log_actor_idx on public.audit_log (actor_id);
alter table public.audit_log enable row level security;
create policy "audit: lecture admin" on public.audit_log
  for select to authenticated using (private.el_has_role('{admin}'));
grant select on public.audit_log to authenticated;
grant insert on public.audit_log to service_role;

create or replace function private.tg_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_row     jsonb := to_jsonb(coalesce(new, old)) - 'secret_cipher';
  v_action  text  := tg_op;
  v_changes jsonb;
  v_id      text  := v_row ->> 'id';
  v_summary text  := coalesce(v_row ->> 'number', v_row ->> 'name', v_row ->> 'title', v_row ->> 'label',
                              v_row ->> 'reference', v_row ->> 'email', v_row ->> 'file_name', v_row ->> 'key');
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value))
    into v_changes
    from jsonb_each(to_jsonb(new) - 'secret_cipher') n
    join jsonb_each(to_jsonb(old) - 'secret_cipher') o using (key)
    where n.value is distinct from o.value and n.key not in ('updated_at');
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

create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function private.tg_audit();

-- Connexion : tracée par l'application juste après l'authentification
create or replace function public.log_login()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not private.el_is_member() then return; end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, summary)
  select id, 'LOGIN', 'auth', id, email from public.profiles where id = auth.uid();
end $$;
revoke execute on function public.log_login() from public, anon;
grant execute on function public.log_login() to authenticated;
