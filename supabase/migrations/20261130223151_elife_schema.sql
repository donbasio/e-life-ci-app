-- =============================================================================
-- E-LIFE CÔTE D'IVOIRE — Schéma métier
-- Clients & sites domotiques, coffre-fort multi-plateformes chiffré, fichiers,
-- catalogue, proformas / devis, factures avec échéancier d'acomptes, avoirs.
-- =============================================================================

create type public.client_type        as enum ('particulier', 'entreprise');
create type public.contact_role       as enum ('proprietaire', 'architecte', 'electricien', 'gestionnaire', 'autre');
create type public.installation_type  as enum ('residentiel', 'tertiaire');
create type public.site_status        as enum ('etude', 'chantier', 'service', 'maintenance', 'archive');
create type public.platform           as enum ('loxone', 'home_assistant', 'tuya', 'mixte', 'autre');
create type public.vault_category     as enum ('loxone', 'home_assistant', 'tuya', 'autre', 'reseau', 'video', 'energie');
create type public.renewal_kind       as enum ('nabu_casa', 'dns', 'maintenance', 'licence', 'abonnement', 'autre');
create type public.quote_type         as enum ('proforma', 'devis');
create type public.quote_status       as enum ('brouillon', 'envoye', 'accepte', 'refuse', 'expire', 'converti');
create type public.invoice_status     as enum ('brouillon', 'emise', 'annulee');
create type public.credit_status      as enum ('brouillon', 'emis', 'annule');

-- -----------------------------------------------------------------------------
-- Numérotation : PRF-2026-0001, DEV-, FAC- (à l'émission), AV- (à l'émission)
-- -----------------------------------------------------------------------------
create table public.document_counters (
  prefix text not null, year int not null, last_value int not null default 0,
  primary key (prefix, year)
);
create or replace function private.next_number(p_prefix text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_year int := extract(year from now() at time zone 'Africa/Abidjan')::int;
  v_next int;
begin
  insert into public.document_counters as c (prefix, year, last_value) values (p_prefix, v_year, 1)
  on conflict (prefix, year) do update set last_value = c.last_value + 1
  returning last_value into v_next;
  return format('%s-%s-%s', p_prefix, v_year, lpad(v_next::text, 4, '0'));
end $$;

-- -----------------------------------------------------------------------------
-- Paramètres société + cachet
-- -----------------------------------------------------------------------------
create table public.company_settings (
  id              smallint primary key default 1 check (id = 1),
  name            text not null default 'E-LIFE CÔTE D''IVOIRE',
  legal_form      text default 'SARL au capital de 1 000 000 F CFA',
  address         text default 'Treichville Avenue 14 Rue 14 barrée, 16 BP 63 Abidjan 16',
  city            text default 'Abidjan',
  phone           text default '+225 07 89 01 02 00',
  mobile          text,
  email           text default 'abbas.toure@e-life.ci',
  website         text default 'www.e-life.ci',
  ncc             text default '2302935M',
  rccm            text default 'CI-ABJ-03-2023-B12-02486',
  tax_center      text default 'Impôts de Treichville I',
  tax_regime      text default 'TEE',
  bank_details    text default 'Bridge Bank CI131 01002 100000258126 07',
  manager_name    text default 'Touré Abbas',
  manager_title   text not null default 'Le Co-Gérant',
  signature_city  text not null default 'Abidjan',
  default_vat_rate numeric(5,2) not null default 0,
  quote_validity_days int not null default 30 check (quote_validity_days between 1 and 365),
  payment_terms_days  int not null default 0 check (payment_terms_days between 0 and 365),
  default_installments jsonb not null default
    '[{"label":"Acompte à la commande","pct":50},{"label":"À la livraison du matériel","pct":30},{"label":"À la mise en service","pct":20}]',
  invoice_footer  text default 'Merci pour votre confiance. Le matériel reste la propriété d''E-LIFE Côte d''Ivoire jusqu''au paiement intégral.',
  quote_footer    text default 'Partenaire officiel Loxone (Silver Partner). Garantie constructeur sur le matériel, programmation garantie 12 mois.',
  updated_at      timestamptz not null default now()
);
insert into public.company_settings (id) values (1);
create trigger company_settings_updated_at before update on public.company_settings
  for each row execute function private.tg_set_updated_at();

create table public.company_assets (
  key         text primary key check (key in ('stamp')),
  data_url    text not null check (data_url like 'data:image/%;base64,%' and length(data_url) < 1500000),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) default auth.uid()
);
create index company_assets_updated_by_idx on public.company_assets (updated_by);
create trigger company_assets_updated_at before update on public.company_assets
  for each row execute function private.tg_set_updated_at();

-- -----------------------------------------------------------------------------
-- Clients, contacts, sites / installations
-- -----------------------------------------------------------------------------
create table public.clients (
  id            uuid primary key default gen_random_uuid(),
  type          public.client_type not null default 'particulier',
  name          text not null,
  ncc           text,
  rccm          text,
  phone         text,
  email         text,
  address       text,
  city          text default 'Abidjan',
  notes         text,
  created_by    uuid references public.profiles (id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint clients_ncc_required check (type = 'particulier' or nullif(trim(ncc), '') is not null),
  constraint clients_email_format check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
create unique index clients_ncc_uidx on public.clients (upper(ncc)) where ncc is not null;
create index clients_name_idx on public.clients (lower(name));
create index clients_created_by_idx on public.clients (created_by);
create trigger clients_updated_at before update on public.clients
  for each row execute function private.tg_set_updated_at();

create table public.client_contacts (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  role        public.contact_role not null default 'autre',
  name        text not null,
  company     text,
  phone       text,
  email       text,
  notes       text,
  created_at  timestamptz not null default now()
);
create index client_contacts_client_idx on public.client_contacts (client_id);

create table public.sites (
  id                 uuid primary key default gen_random_uuid(),
  client_id          uuid not null references public.clients (id) on delete restrict,
  name               text not null,                 -- « Villa Cocody », « Bureaux Plateau »
  address            text,
  city               text default 'Abidjan',
  installation_type  public.installation_type not null default 'residentiel',
  platform           public.platform not null default 'loxone',
  status             public.site_status not null default 'etude',
  commissioned_at    date,                          -- mise en service
  maintenance_until  date,                          -- fin du contrat de maintenance
  notes              text,
  created_by         uuid references public.profiles (id) default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index sites_client_idx on public.sites (client_id);
create index sites_status_idx on public.sites (status);
create index sites_created_by_idx on public.sites (created_by);
create trigger sites_updated_at before update on public.sites
  for each row execute function private.tg_set_updated_at();

-- Échéances à renouveler : Nabu Casa, DNS, maintenance, licences…
create table public.site_renewals (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null references public.sites (id) on delete cascade,
  kind        public.renewal_kind not null,
  label       text not null,
  due_date    date not null,
  amount      numeric(14,0),
  done        boolean not null default false,
  notes       text,
  created_at  timestamptz not null default now()
);
create index site_renewals_site_idx on public.site_renewals (site_id);
create index site_renewals_due_idx on public.site_renewals (due_date) where not done;

-- Fichiers (Storage « sites ») : {site_id}/{kind}/{uuid}-{fichier}
create table public.site_files (
  id           uuid primary key default gen_random_uuid(),
  site_id      uuid not null references public.sites (id) on delete cascade,
  kind         text not null check (kind in ('schema_electrique', 'plan_implantation', 'sauvegarde_loxone',
                 'snapshot_home_assistant', 'pv_reception', 'fiche_intervention', 'photo', 'autre')),
  path         text not null unique,
  file_name    text not null,
  size_bytes   bigint,
  mime_type    text,
  notes        text,
  uploaded_by  uuid references public.profiles (id) default auth.uid(),
  created_at   timestamptz not null default now()
);
create index site_files_site_idx on public.site_files (site_id);
create index site_files_uploaded_by_idx on public.site_files (uploaded_by);

-- -----------------------------------------------------------------------------
-- Coffre-fort multi-plateformes (par site)
--   vault_entries : un bloc d'accès (Miniserver Loxone, HA, compte Tuya, routeur, NVR…)
--   vault_fields  : champs libres du bloc ; les secrets sont chiffrés (pgcrypto, AES-256)
--                   avec une clé conservée dans Supabase Vault, jamais exposée.
-- -----------------------------------------------------------------------------
create table public.vault_entries (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null references public.sites (id) on delete cascade,
  category    public.vault_category not null,
  title       text not null,                  -- « Miniserver Gen 2 — Villa », « Routeur Orange Pro »
  platform_name text,                         -- pour « autre » : KNX, Ajax, Somfy…
  notes       text,
  created_by  uuid references public.profiles (id) default auth.uid(),
  updated_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index vault_entries_site_idx on public.vault_entries (site_id);
create index vault_entries_created_by_idx on public.vault_entries (created_by);
create index vault_entries_updated_by_idx on public.vault_entries (updated_by);
create trigger vault_entries_updated_at before update on public.vault_entries
  for each row execute function private.tg_set_updated_at();

create table public.vault_fields (
  id             uuid primary key default gen_random_uuid(),
  entry_id       uuid not null references public.vault_entries (id) on delete cascade,
  position       int not null default 0,
  label          text not null,               -- « IP locale », « Mot de passe admin »…
  value_text     text,                        -- valeur en clair (champs non secrets uniquement)
  is_secret      boolean not null default false,
  secret_cipher  bytea,                       -- valeur chiffrée (champs secrets uniquement)
  updated_at     timestamptz not null default now(),
  constraint vault_fields_secret_consistency check (
    (is_secret and value_text is null) or (not is_secret and secret_cipher is null))
);
create index vault_fields_entry_idx on public.vault_fields (entry_id);

-- Chaque consultation / copie d'un secret est journalisée
create table public.vault_access_log (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles (id) on delete set null,
  action      text not null check (action in ('reveal', 'copy')),
  field_id    uuid,
  field_label text,
  entry_id    uuid,
  entry_title text,
  site_id     uuid,
  site_name   text,
  client_name text,
  created_at  timestamptz not null default now()
);
create index vault_access_log_created_idx on public.vault_access_log (created_at desc);
create index vault_access_log_user_idx on public.vault_access_log (user_id);

-- -----------------------------------------------------------------------------
-- Catalogue équipements & prestations
-- -----------------------------------------------------------------------------
create table public.catalog_items (
  id           uuid primary key default gen_random_uuid(),
  code         text not null,
  category     text not null,              -- « Loxone », « Home Assistant », « Tuya / Smart Life »…
  label        text not null,
  description  text,
  unit         text not null default 'u',
  unit_price   numeric(14,0) check (unit_price is null or unit_price >= 0),   -- null : prix saisi au devis
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index catalog_items_code_uidx on public.catalog_items (upper(code));
create trigger catalog_items_updated_at before update on public.catalog_items
  for each row execute function private.tg_set_updated_at();

-- -----------------------------------------------------------------------------
-- Proformas / devis, factures, avoirs, échéancier, règlements
-- -----------------------------------------------------------------------------
create table public.quotes (
  id            uuid primary key default gen_random_uuid(),
  doc_type      public.quote_type not null default 'devis',
  number        text unique,                        -- PRF- ou DEV- (attribué à la création)
  client_id     uuid not null references public.clients (id) on delete restrict,
  site_id       uuid references public.sites (id) on delete set null,
  title         text,                               -- objet : « Domotique Loxone — Villa Cocody »
  status        public.quote_status not null default 'brouillon',
  issue_date    date not null default current_date,
  valid_until   date,
  notes         text,
  total_ht      numeric(14,0) not null default 0,
  total_vat     numeric(14,0) not null default 0,
  total_ttc     numeric(14,0) not null default 0,
  created_by    uuid references public.profiles (id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index quotes_client_idx on public.quotes (client_id);
create index quotes_site_idx on public.quotes (site_id);
create index quotes_created_by_idx on public.quotes (created_by);
create trigger quotes_updated_at before update on public.quotes
  for each row execute function private.tg_set_updated_at();

create table public.invoices (
  id               uuid primary key default gen_random_uuid(),
  number           text unique,                     -- FAC- attribué à l'émission
  client_id        uuid not null references public.clients (id) on delete restrict,
  site_id          uuid references public.sites (id) on delete set null,
  quote_id         uuid references public.quotes (id) on delete set null,
  title            text,
  status           public.invoice_status not null default 'brouillon',
  issue_date       date,
  due_date         date,
  notes            text,
  total_ht         numeric(14,0) not null default 0,
  total_vat        numeric(14,0) not null default 0,
  total_ttc        numeric(14,0) not null default 0,
  amount_credited  numeric(14,0) not null default 0,
  amount_paid      numeric(14,0) not null default 0,
  payment_status   public.payment_status not null default 'impaye',
  cancel_reason    text,
  issued_by        uuid references public.profiles (id),
  created_by       uuid references public.profiles (id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index invoices_client_idx on public.invoices (client_id);
create index invoices_site_idx on public.invoices (site_id);
create index invoices_quote_idx on public.invoices (quote_id);
create index invoices_issue_idx on public.invoices (issue_date);
create index invoices_issued_by_idx on public.invoices (issued_by);
create index invoices_created_by_idx on public.invoices (created_by);
create trigger invoices_updated_at before update on public.invoices
  for each row execute function private.tg_set_updated_at();

create table public.credit_notes (
  id            uuid primary key default gen_random_uuid(),
  number        text unique,
  invoice_id    uuid not null references public.invoices (id) on delete restrict,
  client_id     uuid not null references public.clients (id) on delete restrict,
  status        public.credit_status not null default 'brouillon',
  issue_date    date,
  reason        text not null default '',
  notes         text,
  total_ht      numeric(14,0) not null default 0,
  total_vat     numeric(14,0) not null default 0,
  total_ttc     numeric(14,0) not null default 0,
  issued_by     uuid references public.profiles (id),
  created_by    uuid references public.profiles (id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index credit_notes_invoice_idx on public.credit_notes (invoice_id);
create index credit_notes_client_idx on public.credit_notes (client_id);
create index credit_notes_issued_by_idx on public.credit_notes (issued_by);
create index credit_notes_created_by_idx on public.credit_notes (created_by);
create trigger credit_notes_updated_at before update on public.credit_notes
  for each row execute function private.tg_set_updated_at();

-- Lignes : même calcul que les autres logiciels du groupe (TTC, TVA à 0 par défaut)
create table public.quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  catalog_id uuid references public.catalog_items (id) on delete set null,
  position int not null default 0,
  label text not null,
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  unit_price_ht numeric(14,0) not null check (unit_price_ht >= 0),
  discount_pct numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  vat_rate numeric(5,2) not null default 0,
  line_ht numeric(14,0) generated always as (round(quantity * unit_price_ht * (1 - discount_pct / 100))) stored
);
create index quote_items_quote_idx on public.quote_items (quote_id);
create index quote_items_catalog_idx on public.quote_items (catalog_id);

create table public.invoice_items (like public.quote_items including defaults including generated including constraints);
alter table public.invoice_items rename column quote_id to invoice_id;
alter table public.invoice_items add primary key (id);
alter table public.invoice_items add foreign key (invoice_id) references public.invoices (id) on delete cascade;
alter table public.invoice_items add foreign key (catalog_id) references public.catalog_items (id) on delete set null;
create index invoice_items_invoice_idx on public.invoice_items (invoice_id);
create index invoice_items_catalog_idx on public.invoice_items (catalog_id);

create table public.credit_note_items (like public.quote_items including defaults including generated including constraints);
alter table public.credit_note_items rename column quote_id to credit_note_id;
alter table public.credit_note_items add primary key (id);
alter table public.credit_note_items add foreign key (credit_note_id) references public.credit_notes (id) on delete cascade;
alter table public.credit_note_items add foreign key (catalog_id) references public.catalog_items (id) on delete set null;
create index credit_note_items_cn_idx on public.credit_note_items (credit_note_id);
create index credit_note_items_catalog_idx on public.credit_note_items (catalog_id);

-- Échéancier d'acomptes (devis ou facture) : 50 % commande, 30 % livraison, 20 % mise en service
create table public.installments (
  id          uuid primary key default gen_random_uuid(),
  quote_id    uuid references public.quotes (id) on delete cascade,
  invoice_id  uuid references public.invoices (id) on delete cascade,
  position    int not null default 0,
  label       text not null,
  pct         numeric(5,2) not null check (pct > 0 and pct <= 100),
  constraint installments_one_parent check ((quote_id is null) <> (invoice_id is null))
);
create index installments_quote_idx on public.installments (quote_id);
create index installments_invoice_idx on public.installments (invoice_id);

create table public.payments (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references public.invoices (id) on delete restrict,
  installment_id uuid references public.installments (id) on delete set null,
  amount      numeric(14,0) not null check (amount > 0),
  method      public.payment_method not null,
  paid_at     date not null default current_date,
  reference   text,
  notes       text,
  created_by  uuid references public.profiles (id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create index payments_invoice_idx on public.payments (invoice_id);
create index payments_installment_idx on public.payments (installment_id);
create index payments_paid_idx on public.payments (paid_at);
create index payments_created_by_idx on public.payments (created_by);
