-- =============================================================================
-- E-LIFE CÔTE D'IVOIRE — Sécurité (RLS), droits de l'API, Storage
--
--   Co-Gérant / Admin      : tout ; coffre-fort ; journaux ; paramètres
--   Intégrateur / Technicien : clients, sites, fiches techniques, fichiers ;
--                              coffre-fort uniquement si « vault_access » ; pas de facturation
--   Commercial / Facturation : clients, sites, catalogue, devis, factures, règlements ;
--                              jamais le coffre-fort ni les sauvegardes de configuration
-- =============================================================================

do $$
declare t text;
begin
  foreach t in array array['document_counters', 'company_settings', 'company_assets', 'clients', 'client_contacts',
    'sites', 'site_renewals', 'site_files', 'vault_entries', 'vault_fields', 'vault_access_log', 'catalog_items',
    'quotes', 'quote_items', 'invoices', 'invoice_items', 'credit_notes', 'credit_note_items', 'installments', 'payments']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Société
create policy "société: lecture" on public.company_settings for select to authenticated using (private.el_is_member());
create policy "société: modification admin" on public.company_settings for update to authenticated
  using (private.el_has_role('{admin}')) with check (private.el_has_role('{admin}'));
create policy "cachet: lecture" on public.company_assets for select to authenticated using (private.el_is_member());
create policy "cachet: ajout admin" on public.company_assets for insert to authenticated with check (private.el_has_role('{admin}'));
create policy "cachet: modification admin" on public.company_assets for update to authenticated
  using (private.el_has_role('{admin}')) with check (private.el_has_role('{admin}'));
create policy "cachet: suppression admin" on public.company_assets for delete to authenticated using (private.el_has_role('{admin}'));

-- Clients, contacts, sites, échéances : toute l'équipe ; suppression Co-Gérant
do $$
declare t text;
begin
  foreach t in array array['clients', 'client_contacts', 'sites', 'site_renewals']
  loop
    execute format('create policy "%1$s: lecture" on public.%1$I for select to authenticated using (private.el_is_member())', t);
    execute format('create policy "%1$s: ajout" on public.%1$I for insert to authenticated with check (private.el_is_member())', t);
    execute format('create policy "%1$s: modification" on public.%1$I for update to authenticated using (private.el_is_member()) with check (private.el_is_member())', t);
  end loop;
end $$;
create policy "clients: suppression admin" on public.clients for delete to authenticated using (private.el_has_role('{admin}'));
create policy "sites: suppression admin" on public.sites for delete to authenticated using (private.el_has_role('{admin}'));
create policy "client_contacts: suppression" on public.client_contacts for delete to authenticated using (private.el_is_member());
create policy "site_renewals: suppression" on public.site_renewals for delete to authenticated using (private.el_is_member());

-- Fichiers de site : les sauvegardes de configuration contiennent des identifiants → coffre-fort
create policy "fichiers: lecture" on public.site_files for select to authenticated
  using (private.el_is_member() and (kind not in ('sauvegarde_loxone', 'snapshot_home_assistant') or private.el_can_vault()));
create policy "fichiers: ajout" on public.site_files for insert to authenticated
  with check (private.el_is_member() and (kind not in ('sauvegarde_loxone', 'snapshot_home_assistant') or private.el_can_vault()));
create policy "fichiers: suppression" on public.site_files for delete to authenticated
  using (private.el_has_role('{admin}') or uploaded_by = (select auth.uid()));

-- Coffre-fort : lecture des métadonnées pour les personnes autorisées ; écriture par RPC uniquement
create policy "coffre: blocs lecture" on public.vault_entries for select to authenticated using (private.el_can_vault());
create policy "coffre: champs lecture" on public.vault_fields for select to authenticated using (private.el_can_vault());
create policy "coffre: journal lecture" on public.vault_access_log for select to authenticated
  using (private.el_has_role('{admin}') or (user_id = (select auth.uid()) and private.el_can_vault()));

-- Catalogue
create policy "catalogue: lecture" on public.catalog_items for select to authenticated using (private.el_is_member());
create policy "catalogue: ajout" on public.catalog_items for insert to authenticated with check (private.el_has_role('{admin,commercial}'));
create policy "catalogue: modification" on public.catalog_items for update to authenticated
  using (private.el_has_role('{admin,commercial}')) with check (private.el_has_role('{admin,commercial}'));
create policy "catalogue: suppression admin" on public.catalog_items for delete to authenticated using (private.el_has_role('{admin}'));

-- Facturation : Co-Gérant et commercial
do $$
declare t text;
begin
  foreach t in array array['quotes', 'quote_items', 'invoices', 'invoice_items', 'credit_notes', 'credit_note_items', 'installments']
  loop
    execute format('create policy "%1$s: lecture" on public.%1$I for select to authenticated using (private.el_has_role(''{admin,commercial}''))', t);
    execute format('create policy "%1$s: ajout" on public.%1$I for insert to authenticated with check (private.el_has_role(''{admin,commercial}''))', t);
    execute format('create policy "%1$s: modification" on public.%1$I for update to authenticated using (private.el_has_role(''{admin,commercial}'')) with check (private.el_has_role(''{admin,commercial}''))', t);
    execute format('create policy "%1$s: suppression" on public.%1$I for delete to authenticated using (private.el_has_role(''{admin,commercial}''))', t);
  end loop;
end $$;

create policy "règlements: lecture" on public.payments for select to authenticated using (private.el_has_role('{admin,commercial}'));
create policy "règlements: ajout" on public.payments for insert to authenticated with check (private.el_has_role('{admin,commercial}'));
create policy "règlements: correction admin" on public.payments for update to authenticated
  using (private.el_has_role('{admin}')) with check (private.el_has_role('{admin}'));
create policy "règlements: suppression admin" on public.payments for delete to authenticated using (private.el_has_role('{admin}'));

-- -----------------------------------------------------------------------------
-- Droits de l'API (aucun droit pour « anon »)
-- -----------------------------------------------------------------------------
revoke all on public.document_counters from anon, authenticated;
grant select, insert, update, delete on
  public.company_assets, public.clients, public.client_contacts, public.sites, public.site_renewals, public.catalog_items,
  public.quotes, public.quote_items, public.invoices, public.invoice_items, public.credit_notes, public.credit_note_items,
  public.installments, public.payments
to authenticated;
grant select, insert, delete on public.site_files to authenticated;
grant select, update on public.company_settings to authenticated;
grant select on public.vault_entries, public.vault_access_log to authenticated;
-- Le chiffré n'est jamais lisible via l'API, même pour le Co-Gérant (déchiffrement par vault_reveal)
grant select (id, entry_id, position, label, value_text, is_secret, updated_at) on public.vault_fields to authenticated;

do $$
declare f text;
begin
  foreach f in array array['public.vault_save_entry(jsonb)', 'public.vault_reveal(uuid, text)', 'public.vault_delete_entry(uuid)',
    'public.global_search(text)', 'public.quote_to_invoice(uuid)', 'public.invoice_to_credit_note(uuid)', 'public.dashboard_kpis()']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Storage « sites » : {site_id}/{kind}/{uuid}-{fichier} (50 Mo max)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('sites', 'sites', false, 52428800)
on conflict (id) do nothing;

create policy "storage sites: lecture" on storage.objects for select to authenticated using (
  bucket_id = 'sites' and private.el_is_member()
  and ((storage.foldername(name))[2] not in ('sauvegarde_loxone', 'snapshot_home_assistant') or private.el_can_vault()));
create policy "storage sites: dépôt" on storage.objects for insert to authenticated with check (
  bucket_id = 'sites' and private.el_is_member()
  and exists (select 1 from public.sites s where s.id::text = (storage.foldername(name))[1])
  and ((storage.foldername(name))[2] not in ('sauvegarde_loxone', 'snapshot_home_assistant') or private.el_can_vault()));
create policy "storage sites: suppression" on storage.objects for delete to authenticated using (
  bucket_id = 'sites' and (private.el_has_role('{admin}') or owner_id = (select auth.uid())::text));
