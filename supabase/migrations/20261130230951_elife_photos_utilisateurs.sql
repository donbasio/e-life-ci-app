-- Photo de profil des utilisateurs : image carrée compressée (~256 px), posée par le Co-Gérant
-- (la mise à jour des profils est déjà réservée au Co-Gérant par la RLS).
alter table public.profiles
  add column if not exists avatar text
  check (avatar is null or (avatar like 'data:image/%;base64,%' and length(avatar) < 300000));

-- Le journal d'audit n'enregistre ni le chiffré du coffre-fort ni l'image (trop volumineuse)
create or replace function private.tg_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_new     jsonb := to_jsonb(new);
  v_old     jsonb := to_jsonb(old);
  v_row     jsonb := coalesce(v_new, v_old) - 'secret_cipher' - 'avatar';
  v_action  text  := tg_op;
  v_changes jsonb;
  v_id      text  := v_row ->> 'id';
  v_summary text  := coalesce(v_row ->> 'number', v_row ->> 'name', v_row ->> 'title', v_row ->> 'label',
                              v_row ->> 'reference', v_row ->> 'email', v_row ->> 'file_name', v_row ->> 'key');
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value))
    into v_changes
    from jsonb_each(v_new - 'secret_cipher' - 'avatar') n
    join jsonb_each(v_old - 'secret_cipher' - 'avatar') o using (key)
    where n.value is distinct from o.value and n.key not in ('updated_at');
    if (v_new ->> 'avatar') is distinct from (v_old ->> 'avatar') then
      v_changes := coalesce(v_changes, '{}') || jsonb_build_object('photo', case when v_new ->> 'avatar' is null then 'retirée' else 'modifiée' end);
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
