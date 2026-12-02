-- =============================================================================
-- Routeurs pilotés via Home Assistant (ex. ASUS TUF-AX4200, ASUS ExpertWiFi EBR63)
-- Le routeur est intégré dans le Home Assistant du site (intégration AsusRouter), qui expose
-- un bouton « redémarrer » (entité button.xxx_reboot). E-LIFE ne fait qu'appuyer sur ce bouton,
-- via l'accès à distance chiffré du Home Assistant. Aucune donnée du routeur n'est lue.
-- =============================================================================

create table public.monitor_routers (
  id          uuid primary key default gen_random_uuid(),
  monitor_id  uuid not null references public.site_monitors (id) on delete cascade,
  label       text not null check (length(trim(label)) between 2 and 60),
  entity_id   text not null check (entity_id ~ '^button\.[a-z0-9_]{1,120}$'),
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  unique (monitor_id, entity_id)
);
alter table public.monitor_routers enable row level security;
create policy "routeurs: lecture" on public.monitor_routers for select to authenticated using (private.el_can_supervise());
grant select on public.monitor_routers to authenticated;
grant all on public.monitor_routers to service_role;

-- Ajout / modification / retrait (Co-Gérant et intégrateurs)
create or replace function public.monitor_router_save(p_monitor uuid, p_id uuid, p_label text, p_entity text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare m public.site_monitors; v_id uuid; v_entity text := lower(trim(coalesce(p_entity, '')));
begin
  if not private.el_can_supervise() then raise exception 'Accès réservé au Co-Gérant et aux intégrateurs.'; end if;
  select * into m from public.site_monitors where id = p_monitor;
  if m.id is null or m.system <> 'home_assistant' then raise exception 'Le routeur doit être rattaché au Home Assistant du site.'; end if;
  if v_entity !~ '^button\.[a-z0-9_]{1,120}$' then
    raise exception 'Entité invalide : indiquez le bouton de redémarrage du routeur (ex. button.tuf_ax4200_reboot).';
  end if;
  if coalesce(length(trim(p_label)), 0) < 2 then raise exception 'Indiquez le nom du routeur.'; end if;
  if p_id is null then
    insert into public.monitor_routers (monitor_id, label, entity_id) values (p_monitor, trim(p_label), v_entity) returning id into v_id;
  else
    update public.monitor_routers set label = trim(p_label), entity_id = v_entity
     where id = p_id and monitor_id = p_monitor returning id into v_id;
    if v_id is null then raise exception 'Routeur introuvable.'; end if;
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, summary, changes)
  values (auth.uid(), case when p_id is null then 'INSERT' else 'UPDATE' end, 'monitor_routers', m.site_id,
          (select name from public.sites where id = m.site_id), jsonb_build_object('routeur', trim(p_label), 'entité', v_entity));
  return v_id;
exception when unique_violation then
  raise exception 'Cette entité est déjà déclarée pour ce Home Assistant.';
end $$;
revoke execute on function public.monitor_router_save(uuid, uuid, text, text) from public, anon;
grant execute on function public.monitor_router_save(uuid, uuid, text, text) to authenticated;

create or replace function public.monitor_router_delete(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.monitor_routers; v_site uuid;
begin
  if not private.el_can_supervise() then raise exception 'Accès réservé au Co-Gérant et aux intégrateurs.'; end if;
  delete from public.monitor_routers where id = p_id returning * into r;
  if r.id is null then return; end if;
  select site_id into v_site from public.site_monitors where id = r.monitor_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, summary, changes)
  values (auth.uid(), 'DELETE', 'monitor_routers', v_site, (select name from public.sites where id = v_site),
          jsonb_build_object('routeur retiré', r.label));
end $$;
revoke execute on function public.monitor_router_delete(uuid) from public, anon;
grant execute on function public.monitor_router_delete(uuid) to authenticated;

-- Préparation du redémarrage d'un routeur (appelée UNIQUEMENT par la fonction serveur « site-command »)
create or replace function public.monitor_router_prepare(p_router uuid, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare rt public.monitor_routers; m public.site_monitors; r public.monitor_remote_access; v_role public.el_role; v_name text;
begin
  select role into v_role from public.profiles where id = p_user and is_active;
  if v_role is null or v_role not in ('admin', 'integrateur') then raise exception 'Accès réservé au Co-Gérant et aux intégrateurs.'; end if;
  select * into rt from public.monitor_routers where id = p_router;
  if rt.id is null then raise exception 'Routeur introuvable.'; end if;
  select * into m from public.site_monitors where id = rt.monitor_id;
  select * into r from public.monitor_remote_access where monitor_id = rt.monitor_id;
  if r.monitor_id is null then raise exception 'Accès à distance du Home Assistant non configuré.'; end if;
  select coalesce(full_name, email) into v_name from public.profiles where id = p_user;
  insert into public.site_events (site_id, monitor_id, severity, kind, title, source)
  values (m.site_id, m.id, 'avertissement', 'router_reboot', left(rt.label || ' : redémarrage demandé par ' || v_name, 160), 'systeme');
  insert into public.audit_log (actor_id, action, entity, entity_id, summary, changes)
  values (p_user, 'COMMAND', 'monitor_routers', m.site_id, (select name from public.sites where id = m.site_id),
          jsonb_build_object('commande', 'redémarrage routeur', 'routeur', rt.label));
  return jsonb_build_object('url', r.base_url, 'token', extensions.pgp_sym_decrypt(r.token_cipher, private.vault_key()),
                            'entity_id', rt.entity_id, 'monitor_id', m.id, 'label', rt.label);
end $$;
revoke execute on function public.monitor_router_prepare(uuid, uuid) from public, anon, authenticated;
grant execute on function public.monitor_router_prepare(uuid, uuid) to service_role;

-- Échec d'un redémarrage de routeur (fonction serveur)
create or replace function public.monitor_router_result(p_router uuid, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare rt public.monitor_routers; v_site uuid;
begin
  select * into rt from public.monitor_routers where id = p_router;
  if rt.id is null then return; end if;
  select site_id into v_site from public.site_monitors where id = rt.monitor_id;
  insert into public.site_events (site_id, monitor_id, severity, kind, title, source)
  values (v_site, rt.monitor_id, 'avertissement', 'router_reboot_failed',
          left(rt.label || ' : échec du redémarrage (' || coalesce(p_message, 'erreur') || ')', 160), 'systeme');
end $$;
revoke execute on function public.monitor_router_result(uuid, text) from public, anon, authenticated;
grant execute on function public.monitor_router_result(uuid, text) to service_role;
