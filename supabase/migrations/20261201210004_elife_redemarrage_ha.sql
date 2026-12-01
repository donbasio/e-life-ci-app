-- =============================================================================
-- Redémarrage à distance de Home Assistant (accès administrateur détenu par E-LIFE)
-- L'adresse distante (Nabu Casa / DynDNS en HTTPS) et le jeton d'accès longue durée sont
-- chiffrés (pgcrypto, clé du coffre-fort). Ils ne sont JAMAIS renvoyés à l'application :
-- seule la fonction serveur « site-command » les déchiffre, uniquement pour redémarrer.
-- =============================================================================

create table public.monitor_remote_access (
  monitor_id    uuid primary key references public.site_monitors (id) on delete cascade,
  base_url      text not null check (base_url ~ '^https://[a-z0-9.-]+(:[0-9]{2,5})?/?$'),
  token_cipher  bytea not null,
  token_hint    text,
  updated_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at    timestamptz not null default now()
);
alter table public.monitor_remote_access enable row level security;
create policy "accès distant: lecture" on public.monitor_remote_access for select to authenticated using (private.el_can_supervise());
-- jamais le jeton chiffré côté application
grant select (monitor_id, base_url, token_hint, updated_by, updated_at) on public.monitor_remote_access to authenticated;
grant all on public.monitor_remote_access to service_role;

-- Enregistrement / remplacement / retrait (Co-Gérant et intégrateurs)
create or replace function public.monitor_set_remote(p_monitor uuid, p_url text, p_token text)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.site_monitors; v_url text;
begin
  if not private.el_can_supervise() then raise exception 'Accès réservé au Co-Gérant et aux intégrateurs.'; end if;
  select * into m from public.site_monitors where id = p_monitor;
  if m.id is null then raise exception 'Supervision introuvable.'; end if;
  if m.system <> 'home_assistant' then raise exception 'Le redémarrage à distance concerne Home Assistant uniquement.'; end if;
  if p_url is null then
    delete from public.monitor_remote_access where monitor_id = p_monitor;
  else
    v_url := lower(rtrim(trim(p_url), '/'));
    if v_url !~ '^https://[a-z0-9.-]+(:[0-9]{2,5})?$' then
      raise exception 'Adresse invalide : indiquez l''adresse HTTPS de Home Assistant (ex. https://xxxx.ui.nabu.casa).';
    end if;
    if v_url ~ '^https://(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' then
      raise exception 'Adresse locale refusée : utilisez l''adresse accessible depuis internet (Nabu Casa ou DynDNS).';
    end if;
    if coalesce(length(p_token), 0) < 20 then
      if exists (select 1 from public.monitor_remote_access where monitor_id = p_monitor) and coalesce(p_token, '') = '' then
        update public.monitor_remote_access set base_url = v_url, updated_by = auth.uid(), updated_at = now() where monitor_id = p_monitor;
      else
        raise exception 'Jeton d''accès manquant ou trop court.';
      end if;
    else
      insert into public.monitor_remote_access (monitor_id, base_url, token_cipher, token_hint)
      values (p_monitor, v_url, extensions.pgp_sym_encrypt(p_token, private.vault_key(), 'cipher-algo=aes256'), right(p_token, 4))
      on conflict (monitor_id) do update
         set base_url = excluded.base_url, token_cipher = excluded.token_cipher, token_hint = excluded.token_hint,
             updated_by = auth.uid(), updated_at = now();
    end if;
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, summary, changes)
  values (auth.uid(), case when p_url is null then 'DELETE' else 'UPDATE' end, 'monitor_remote_access', m.site_id,
          (select name from public.sites where id = m.site_id),
          jsonb_build_object('accès à distance Home Assistant', case when p_url is null then 'retiré' else 'enregistré' end));
end $$;
revoke execute on function public.monitor_set_remote(uuid, text, text) from public, anon;
grant execute on function public.monitor_set_remote(uuid, text, text) to authenticated;

-- Préparation d'une commande (appelée UNIQUEMENT par la fonction serveur « site-command »,
-- avec l'identifiant de l'utilisateur vérifié) : contrôle des droits, trace, accès déchiffré.
create or replace function public.monitor_command_prepare(p_monitor uuid, p_user uuid, p_command text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.site_monitors; r public.monitor_remote_access; v_role public.el_role; v_name text;
begin
  select role into v_role from public.profiles where id = p_user and is_active;
  if v_role is null or v_role not in ('admin', 'integrateur') then raise exception 'Accès réservé au Co-Gérant et aux intégrateurs.'; end if;
  if p_command <> 'restart' then raise exception 'Commande non autorisée.'; end if;
  select * into m from public.site_monitors where id = p_monitor;
  if m.id is null or m.system <> 'home_assistant' then raise exception 'Home Assistant introuvable.'; end if;
  select * into r from public.monitor_remote_access where monitor_id = p_monitor;
  if r.monitor_id is null then raise exception 'Accès à distance non configuré pour ce Home Assistant.'; end if;
  select coalesce(full_name, email) into v_name from public.profiles where id = p_user;
  insert into public.site_events (site_id, monitor_id, severity, kind, title, source)
  values (m.site_id, m.id, 'avertissement', 'restart', private.monitor_label(m.system, m.label) || ' : redémarrage demandé par ' || v_name, 'systeme');
  insert into public.audit_log (actor_id, action, entity, entity_id, summary, changes)
  values (p_user, 'COMMAND', 'site_monitors', m.site_id, (select name from public.sites where id = m.site_id),
          jsonb_build_object('commande', 'redémarrage Home Assistant'));
  return jsonb_build_object('url', r.base_url, 'token', extensions.pgp_sym_decrypt(r.token_cipher, private.vault_key()));
end $$;
revoke execute on function public.monitor_command_prepare(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.monitor_command_prepare(uuid, uuid, text) to service_role;

-- Résultat de la commande (fonction serveur)
create or replace function public.monitor_command_result(p_monitor uuid, p_ok boolean, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.site_monitors;
begin
  select * into m from public.site_monitors where id = p_monitor;
  if m.id is null then return; end if;
  if not p_ok then
    insert into public.site_events (site_id, monitor_id, severity, kind, title, source)
    values (m.site_id, m.id, 'avertissement', 'restart_failed',
            left(private.monitor_label(m.system, m.label) || ' : échec du redémarrage (' || coalesce(p_message, 'erreur') || ')', 160), 'systeme');
  end if;
end $$;
revoke execute on function public.monitor_command_result(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.monitor_command_result(uuid, boolean, text) to service_role;
