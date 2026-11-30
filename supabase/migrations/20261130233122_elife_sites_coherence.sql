-- Un client peut avoir plusieurs sites ; un devis / une facture ne peut viser qu'un site de SON client.
-- (Contrôle uniquement quand le client ou le site du document change : un site transféré à un autre
--  client garde son historique de documents.)
create or replace function private.tg_doc_site_client()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.site_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.site_id is not distinct from old.site_id and new.client_id is not distinct from old.client_id then
    return new;
  end if;
  if not exists (select 1 from public.sites s where s.id = new.site_id and s.client_id = new.client_id) then
    raise exception 'Le site choisi n''appartient pas à ce client' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger quotes_site_client before insert or update of client_id, site_id on public.quotes
  for each row execute function private.tg_doc_site_client();
create trigger invoices_site_client before insert or update of client_id, site_id on public.invoices
  for each row execute function private.tg_doc_site_client();
