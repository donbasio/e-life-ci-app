-- =============================================================================
-- E-LIFE CÔTE D'IVOIRE — Règles métier et coffre-fort chiffré
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Clé de chiffrement du coffre-fort : générée une fois, stockée dans Supabase Vault
-- (chiffrée au repos par Supabase), lisible uniquement par les fonctions ci-dessous.
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'elife_vault_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'elife_vault_key',
                                'Clé AES-256 du coffre-fort des accès clients E-LIFE');
  end if;
end $$;

create or replace function private.vault_key()
returns text language sql stable security definer set search_path = public as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'elife_vault_key'
$$;
revoke execute on function private.vault_key() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Coffre-fort : enregistrement d'un bloc d'accès et de ses champs (chiffrement serveur)
-- p = {id?, site_id, category, title, platform_name?, notes?,
--      fields: [{id?, label, value?, is_secret}]}
-- Pour un secret existant, value absent (null) = valeur inchangée.
-- -----------------------------------------------------------------------------
create or replace function public.vault_save_entry(p jsonb)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id    uuid := nullif(p ->> 'id', '')::uuid;
  v_key   text := private.vault_key();
  f       jsonb;
  v_pos   int := 0;
  v_keep  uuid[] := '{}';
  v_fid   uuid;
  v_val   text;
  v_sec   boolean;
begin
  if not private.el_can_vault() then raise exception 'Accès refusé au coffre-fort.'; end if;
  if v_key is null then raise exception 'Clé du coffre-fort introuvable.'; end if;
  if coalesce(trim(p ->> 'title'), '') = '' then raise exception 'Donnez un nom au bloc d''accès.'; end if;

  if v_id is null then
    insert into public.vault_entries (site_id, category, title, platform_name, notes)
    values ((p ->> 'site_id')::uuid, (p ->> 'category')::public.vault_category, trim(p ->> 'title'),
            nullif(trim(p ->> 'platform_name'), ''), nullif(p ->> 'notes', ''))
    returning id into v_id;
  else
    update public.vault_entries set category = (p ->> 'category')::public.vault_category, title = trim(p ->> 'title'),
           platform_name = nullif(trim(p ->> 'platform_name'), ''), notes = nullif(p ->> 'notes', ''), updated_by = auth.uid()
     where id = v_id;
    if not found then raise exception 'Bloc d''accès introuvable.'; end if;
  end if;

  for f in select * from jsonb_array_elements(coalesce(p -> 'fields', '[]'))
  loop
    if coalesce(trim(f ->> 'label'), '') = '' then continue; end if;
    v_pos := v_pos + 1;
    v_fid := nullif(f ->> 'id', '')::uuid;
    v_sec := coalesce((f ->> 'is_secret')::boolean, false);
    v_val := f ->> 'value';
    if v_fid is not null and exists (select 1 from public.vault_fields where id = v_fid and entry_id = v_id) then
      update public.vault_fields set
        label = trim(f ->> 'label'), position = v_pos, is_secret = v_sec,
        value_text = case when v_sec then null else nullif(v_val, '') end,
        secret_cipher = case
          when not v_sec then null
          when v_val is null then secret_cipher                          -- secret inchangé
          when v_val = '' then null
          else extensions.pgp_sym_encrypt(v_val, v_key, 'cipher-algo=aes256') end,
        updated_at = now()
      where id = v_fid;
    else
      insert into public.vault_fields (entry_id, position, label, is_secret, value_text, secret_cipher)
      values (v_id, v_pos, trim(f ->> 'label'), v_sec,
              case when v_sec then null else nullif(v_val, '') end,
              case when v_sec and coalesce(v_val, '') <> '' then extensions.pgp_sym_encrypt(v_val, v_key, 'cipher-algo=aes256') end)
      returning id into v_fid;
    end if;
    v_keep := v_keep || v_fid;
  end loop;

  delete from public.vault_fields where entry_id = v_id and not (id = any (v_keep));
  update public.vault_entries set updated_at = now(), updated_by = auth.uid() where id = v_id;
  return v_id;
end $$;

-- Révéler / copier un secret : déchiffre et journalise (utilisateur, date, site)
create or replace function public.vault_reveal(p_field_id uuid, p_action text default 'reveal')
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  r record;
  v_plain text;
begin
  if not private.el_can_vault() then raise exception 'Accès refusé au coffre-fort.'; end if;
  if p_action not in ('reveal', 'copy') then raise exception 'Action inconnue.'; end if;
  select f.id, f.label, f.secret_cipher, f.is_secret, e.id entry_id, e.title, s.id site_id, s.name site_name, c.name client_name
    into r
  from public.vault_fields f
  join public.vault_entries e on e.id = f.entry_id
  join public.sites s on s.id = e.site_id
  join public.clients c on c.id = s.client_id
  where f.id = p_field_id;
  if not found or not r.is_secret then raise exception 'Secret introuvable.'; end if;
  v_plain := case when r.secret_cipher is null then ''
                  else extensions.pgp_sym_decrypt(r.secret_cipher, private.vault_key()) end;
  insert into public.vault_access_log (user_id, action, field_id, field_label, entry_id, entry_title, site_id, site_name, client_name)
  values (auth.uid(), p_action, r.id, r.label, r.entry_id, r.title, r.site_id, r.site_name, r.client_name);
  return v_plain;
end $$;

create or replace function public.vault_delete_entry(p_entry_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not private.el_can_vault() then raise exception 'Accès refusé au coffre-fort.'; end if;
  delete from public.vault_entries where id = p_entry_id;
end $$;

-- Recherche globale : clients, sites, blocs d'accès (nom, plateforme, email de compte, n° de série, IP…)
-- Exécutée avec les droits de l'appelant : la RLS masque le coffre-fort aux non-autorisés.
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
    where s.name ilike t.p or s.address ilike t.p or s.platform::text ilike t.p or c.name ilike t.p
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

-- -----------------------------------------------------------------------------
-- Totaux des documents et verrouillage des lignes
-- -----------------------------------------------------------------------------
create or replace function private.tg_doc_totals()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_parent text := tg_argv[0];
  v_fk     text := tg_argv[1];
  v_id     uuid := (to_jsonb(coalesce(new, old)) ->> v_fk)::uuid;
begin
  execute format(
    'update public.%I d set total_ht = s.ht, total_vat = s.vat, total_ttc = s.ht + s.vat
       from (select coalesce(sum(line_ht), 0) ht, coalesce(sum(round(line_ht * vat_rate / 100)), 0) vat
               from public.%I where %I = $1) s
      where d.id = $1', v_parent, tg_table_name, v_fk) using v_id;
  return null;
end $$;
create trigger quote_items_totals after insert or update or delete on public.quote_items
  for each row execute function private.tg_doc_totals('quotes', 'quote_id');
create trigger invoice_items_totals after insert or update or delete on public.invoice_items
  for each row execute function private.tg_doc_totals('invoices', 'invoice_id');
create trigger credit_note_items_totals after insert or update or delete on public.credit_note_items
  for each row execute function private.tg_doc_totals('credit_notes', 'credit_note_id');

create or replace function private.tg_lines_lock()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_parent  text := tg_argv[0];
  v_fk      text := tg_argv[1];
  v_allowed text[] := string_to_array(tg_argv[2], ',');
  v_id      uuid := (to_jsonb(coalesce(new, old)) ->> v_fk)::uuid;
  v_status  text;
begin
  if current_setting('elife.internal', true) = 'on' then return coalesce(new, old); end if;
  execute format('select status::text from public.%I where id = $1', v_parent) into v_status using v_id;
  if v_status is not null and not (v_status = any (v_allowed)) then
    raise exception 'Document figé (statut « % ») : ses lignes ne peuvent plus être modifiées.', v_status;
  end if;
  return coalesce(new, old);
end $$;
create trigger quote_items_lock before insert or update or delete on public.quote_items
  for each row execute function private.tg_lines_lock('quotes', 'quote_id', 'brouillon,envoye,accepte,refuse,expire');
create trigger invoice_items_lock before insert or update or delete on public.invoice_items
  for each row execute function private.tg_lines_lock('invoices', 'invoice_id', 'brouillon');
create trigger credit_note_items_lock before insert or update or delete on public.credit_note_items
  for each row execute function private.tg_lines_lock('credit_notes', 'credit_note_id', 'brouillon');

-- Échéancier figé avec la facture émise
create or replace function private.tg_installments_lock()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  if current_setting('elife.internal', true) = 'on' then return coalesce(new, old); end if;
  if coalesce(new.invoice_id, old.invoice_id) is not null then
    select status::text into v_status from public.invoices where id = coalesce(new.invoice_id, old.invoice_id);
    if v_status <> 'brouillon' then raise exception 'Facture émise : l''échéancier est figé.'; end if;
  else
    select status::text into v_status from public.quotes where id = coalesce(new.quote_id, old.quote_id);
    if v_status = 'converti' then raise exception 'Devis facturé : l''échéancier est figé.'; end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger installments_lock before insert or update or delete on public.installments
  for each row execute function private.tg_installments_lock();

-- -----------------------------------------------------------------------------
-- Proformas / devis : numéro PRF- ou DEV- à la création, validité, conversion
-- -----------------------------------------------------------------------------
create or replace function private.tg_quote_defaults()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := private.next_number(case new.doc_type when 'proforma' then 'PRF' else 'DEV' end);
    new.valid_until := coalesce(new.valid_until,
      new.issue_date + (select quote_validity_days from public.company_settings where id = 1));
    if new.status = 'converti' then raise exception 'Un devis est créé en brouillon.'; end if;
    return new;
  end if;
  if new.doc_type is distinct from old.doc_type or new.number is distinct from old.number then
    raise exception 'Le type et le numéro d''un devis ne peuvent pas changer.';
  end if;
  if current_setting('elife.internal', true) = 'on' then return new; end if;
  if new.status is distinct from old.status and (new.status = 'converti' or old.status = 'converti') then
    raise exception 'Utilisez « Facturer » pour convertir le devis.';
  end if;
  if old.status = 'converti' and new.client_id is distinct from old.client_id then
    raise exception 'Devis facturé : le client est figé.';
  end if;
  return new;
end $$;
create trigger quotes_defaults before insert or update on public.quotes
  for each row execute function private.tg_quote_defaults();

create or replace function private.tg_quote_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'converti' then raise exception 'Un devis facturé ne peut pas être supprimé.'; end if;
  return old;
end $$;
create trigger quotes_delete before delete on public.quotes
  for each row execute function private.tg_quote_delete();

-- Échéancier par défaut (paramètres société) à la création d'un devis
create or replace function private.tg_quote_installments()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.installments (quote_id, position, label, pct)
  select new.id, row_number() over (), x ->> 'label', (x ->> 'pct')::numeric
  from public.company_settings s, jsonb_array_elements(s.default_installments) x
  where s.id = 1;
  return null;
end $$;
create trigger quotes_installments after insert on public.quotes
  for each row execute function private.tg_quote_installments();

create or replace function public.quote_to_invoice(p_quote_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  qt public.quotes%rowtype;
  v_id uuid;
begin
  if not private.el_has_role('{admin,commercial}') then raise exception 'Accès refusé.'; end if;
  select * into qt from public.quotes where id = p_quote_id for update;
  if not found then raise exception 'Devis introuvable.'; end if;
  if qt.status = 'converti' then raise exception 'Ce devis a déjà été facturé.'; end if;
  if qt.status in ('refuse', 'expire') then raise exception 'Devis refusé ou expiré.'; end if;

  insert into public.invoices (client_id, site_id, quote_id, title, notes)
  values (qt.client_id, qt.site_id, qt.id, qt.title, qt.notes) returning id into v_id;
  insert into public.invoice_items (invoice_id, catalog_id, position, label, quantity, unit_price_ht, discount_pct, vat_rate)
  select v_id, catalog_id, position, label, quantity, unit_price_ht, discount_pct, vat_rate
  from public.quote_items where quote_id = qt.id;
  insert into public.installments (invoice_id, position, label, pct)
  select v_id, position, label, pct from public.installments where quote_id = qt.id;

  perform set_config('elife.internal', 'on', true);
  update public.quotes set status = 'converti' where id = qt.id;
  perform set_config('elife.internal', 'off', true);
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- Factures : émission (n° FAC- définitif), annulation, règlements, avoirs
-- -----------------------------------------------------------------------------
create or replace function private.refresh_invoice(p_invoice_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.invoices i set
    amount_paid = p.paid,
    amount_credited = c.credited,
    payment_status = case
      when i.total_ttc - c.credited <= 0 or p.paid >= i.total_ttc - c.credited then 'paye'::public.payment_status
      when p.paid > 0 then 'partiel'::public.payment_status
      else 'impaye'::public.payment_status end
  from (select coalesce(sum(amount), 0) paid from public.payments where invoice_id = p_invoice_id) p,
       (select coalesce(sum(total_ttc), 0) credited from public.credit_notes where invoice_id = p_invoice_id and status = 'emis') c
  where i.id = p_invoice_id;
end $$;

create or replace function private.tg_invoice_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_terms int;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'brouillon' then raise exception 'Seule une facture brouillon peut être supprimée.'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'brouillon' then raise exception 'Une facture est créée en brouillon.'; end if;
    new.number := null;
    return new;
  end if;
  if old.status = 'brouillon' and new.status = 'emise' then
    if not private.el_has_role('{admin,commercial}') then raise exception 'Émission réservée au Co-Gérant et au commercial.'; end if;
    if new.total_ttc <= 0 then raise exception 'Impossible d''émettre une facture vide.'; end if;
    select payment_terms_days into v_terms from public.company_settings where id = 1;
    new.number     := private.next_number('FAC');
    new.issue_date := coalesce(new.issue_date, current_date);
    new.due_date   := coalesce(new.due_date, new.issue_date + coalesce(v_terms, 0));
    new.issued_by  := auth.uid();
  elsif old.status <> 'brouillon' then
    if new.number is distinct from old.number or new.client_id is distinct from old.client_id
       or new.issue_date is distinct from old.issue_date or new.total_ttc is distinct from old.total_ttc then
      raise exception 'Facture émise : les données comptables sont figées (établissez un avoir).';
    end if;
    if new.status = 'brouillon' then raise exception 'Une facture émise ne peut pas repasser en brouillon.'; end if;
    if old.status = 'annulee' and new.status <> 'annulee' then raise exception 'Cette facture est annulée.'; end if;
    if old.status = 'emise' and new.status = 'annulee' then
      if not private.el_has_role('{admin}') then raise exception 'Seul le Co-Gérant peut annuler une facture émise.'; end if;
      if old.amount_paid > 0 then raise exception 'Annulation impossible : des règlements sont enregistrés (établissez un avoir).'; end if;
      if exists (select 1 from public.credit_notes where invoice_id = old.id and status = 'emis') then
        raise exception 'Annulation impossible : un avoir a déjà été émis sur cette facture.';
      end if;
      if coalesce(trim(new.cancel_reason), '') = '' then raise exception 'Indiquez le motif d''annulation.'; end if;
    end if;
  elsif new.status = 'annulee' then
    raise exception 'Une facture brouillon se supprime, elle ne s''annule pas.';
  end if;
  return new;
end $$;
create trigger invoices_guard before insert or update or delete on public.invoices
  for each row execute function private.tg_invoice_guard();

create or replace function private.tg_payment_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  i public.invoices%rowtype;
  v_rest numeric;
begin
  select * into i from public.invoices where id = new.invoice_id;
  if i.status <> 'emise' then raise exception 'Les règlements s''enregistrent sur une facture émise.'; end if;
  if new.installment_id is not null and not exists (select 1 from public.installments where id = new.installment_id and invoice_id = new.invoice_id) then
    raise exception 'Échéance inconnue pour cette facture.';
  end if;
  v_rest := i.total_ttc - i.amount_credited - i.amount_paid;
  if tg_op = 'UPDATE' then v_rest := v_rest + old.amount; end if;
  if new.amount > v_rest then raise exception 'Le montant dépasse le reste à payer (% FCFA).', v_rest; end if;
  return new;
end $$;
create trigger payments_check before insert or update on public.payments
  for each row execute function private.tg_payment_check();

create or replace function private.tg_payment_refresh()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform private.refresh_invoice(coalesce(new.invoice_id, old.invoice_id));
  return null;
end $$;
create trigger payments_refresh after insert or update or delete on public.payments
  for each row execute function private.tg_payment_refresh();

create or replace function private.tg_credit_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare i public.invoices%rowtype;
begin
  if tg_op = 'DELETE' then
    if old.status = 'emis' then raise exception 'Un avoir émis ne peut pas être supprimé.'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    select * into i from public.invoices where id = new.invoice_id;
    if i.status <> 'emise' then raise exception 'Un avoir s''établit sur une facture émise.'; end if;
    new.client_id := i.client_id; new.status := 'brouillon'; new.number := null;
    return new;
  end if;
  if new.invoice_id is distinct from old.invoice_id or new.client_id is distinct from old.client_id then
    raise exception 'La facture d''origine d''un avoir ne peut pas changer.';
  end if;
  if old.status = 'emis' then
    if new.status <> 'emis' or new.number is distinct from old.number or new.total_ttc is distinct from old.total_ttc
       or new.issue_date is distinct from old.issue_date then
      raise exception 'Avoir émis : il est définitif.';
    end if;
    return new;
  end if;
  if old.status = 'annule' and new.status <> 'annule' then raise exception 'Cet avoir est annulé.'; end if;
  if old.status = 'brouillon' and new.status = 'emis' then
    if not private.el_has_role('{admin}') then raise exception 'Seul le Co-Gérant peut émettre un avoir.'; end if;
    if coalesce(trim(new.reason), '') = '' then raise exception 'Indiquez le motif de l''avoir.'; end if;
    if new.total_ttc <= 0 then raise exception 'Impossible d''émettre un avoir vide.'; end if;
    select * into i from public.invoices where id = new.invoice_id for update;
    if new.total_ttc > i.total_ttc - i.amount_credited then
      raise exception 'L''avoir (% FCFA) dépasse le montant restant de la facture (% FCFA).', new.total_ttc, i.total_ttc - i.amount_credited;
    end if;
    new.number := private.next_number('AV');
    new.issue_date := coalesce(new.issue_date, current_date);
    new.issued_by := auth.uid();
  end if;
  return new;
end $$;
create trigger credit_notes_guard before insert or update or delete on public.credit_notes
  for each row execute function private.tg_credit_guard();

create or replace function private.tg_credit_refresh()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then perform private.refresh_invoice(new.invoice_id); end if;
  return null;
end $$;
create trigger credit_notes_refresh after update of status on public.credit_notes
  for each row execute function private.tg_credit_refresh();

create or replace function public.invoice_to_credit_note(p_invoice_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  i public.invoices%rowtype;
  v_id uuid;
begin
  if not private.el_has_role('{admin,commercial}') then raise exception 'Accès refusé.'; end if;
  select * into i from public.invoices where id = p_invoice_id;
  if not found or i.status <> 'emise' then raise exception 'Un avoir s''établit sur une facture émise.'; end if;
  insert into public.credit_notes (invoice_id, client_id) values (i.id, i.client_id) returning id into v_id;
  insert into public.credit_note_items (credit_note_id, catalog_id, position, label, quantity, unit_price_ht, discount_pct, vat_rate)
  select v_id, catalog_id, position, label, quantity, unit_price_ht, discount_pct, vat_rate
  from public.invoice_items where invoice_id = i.id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- Tableau de bord (supervision)
-- -----------------------------------------------------------------------------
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
        (select platform::text, count(*) n from public.sites where status in ('chantier', 'service', 'maintenance') group by platform) x),
    'sites_by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from
        (select status::text, count(*) n from public.sites group by status) x),
    'renewals_due', (select count(*) from public.site_renewals where not done and due_date <= current_date + 30)
  );
end $$;

-- -----------------------------------------------------------------------------
-- Journal d'audit sur les tables métier (le coffre-fort a son propre journal d'accès)
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['company_settings', 'company_assets', 'clients', 'client_contacts', 'sites', 'site_renewals',
                           'site_files', 'vault_entries', 'catalog_items', 'quotes', 'invoices', 'credit_notes', 'payments']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function private.tg_audit()', t, t);
  end loop;
end $$;
