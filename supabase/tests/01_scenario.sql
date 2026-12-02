-- Scénario E-LIFE exécuté sous RLS (rôle « authenticated »)
\set ON_ERROR_STOP 1
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
 ('e0000000-0000-0000-0000-00000000000a','cogerant@e-life.ci','{"role":"admin"}','{"full_name":"Co-Gérant"}'),
 ('e0000000-0000-0000-0000-00000000000b','integ@e-life.ci','{"role":"integrateur"}','{"full_name":"Intégrateur"}'),
 ('e0000000-0000-0000-0000-00000000000c','commercial@e-life.ci','{"role":"commercial"}','{"full_name":"Commercial"}'),
 ('e0000000-0000-0000-0000-00000000000d','pirate@e-life.ci','{}','{"role":"admin"}');
set role authenticated;

set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000d';
do $$ begin
  if private.el_has_role('{admin}') then raise exception 'ECHEC: rôle via user_metadata'; end if;
  raise notice 'OK  rôle lu uniquement dans app_metadata';
end $$;

-- ===== COMMERCIAL : client entreprise, contacts, site
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000c';
do $$ begin
  insert into clients (type, name) values ('entreprise', 'Promoteur X');
  raise exception 'ECHEC: NCC';
exception when check_violation then raise notice 'OK  NCC obligatoire pour une entreprise';
end $$;
insert into clients (id, type, name, ncc, phone) values ('c0000000-0000-0000-0000-000000000001', 'entreprise', 'SCI Les Palmiers', 'CI-778899Z', '+225 07 00 00 00');
insert into client_contacts (client_id, role, name, phone) values
  ('c0000000-0000-0000-0000-000000000001', 'architecte', 'Cabinet Kouamé', '+225 05 11 11 11'),
  ('c0000000-0000-0000-0000-000000000001', 'electricien', 'Elec Pro', '+225 01 22 22 22');
insert into sites (id, client_id, name, address, platform, status, installation_type) values
  ('50000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Villa Cocody', 'Cocody Riviera 3', 'loxone', 'service', 'residentiel');
insert into site_renewals (site_id, kind, label, due_date) values
  ('50000000-0000-0000-0000-000000000001', 'dns', 'DNS Loxone Cloud', current_date + 10);

-- ===== CO-GÉRANT : coffre-fort chiffré
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
select vault_save_entry(jsonb_build_object(
  'site_id', '50000000-0000-0000-0000-000000000001', 'category', 'loxone', 'title', 'Miniserver Gen 2 — Villa',
  'fields', jsonb_build_array(
    jsonb_build_object('label', 'N° de série', 'value', '504F94A1B2C3', 'is_secret', false),
    jsonb_build_object('label', 'URL externe', 'value', 'https://dns.loxonecloud.com/504F94A1B2C3', 'is_secret', false),
    jsonb_build_object('label', 'Identifiant admin', 'value', 'admin', 'is_secret', false),
    jsonb_build_object('label', 'Mot de passe admin', 'value', 'S3cr3t-Lox!', 'is_secret', true)))) as entry_id \gset
do $$
declare v bytea; f uuid;
begin
  reset role;
  select secret_cipher, id into v, f from vault_fields where label = 'Mot de passe admin';
  if v is null or position('S3cr3t' in encode(v, 'escape')) > 0 then raise exception 'ECHEC: secret non chiffré'; end if;
  raise notice 'OK  secret stocké chiffré (pgcrypto AES-256)';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
do $$ begin
  perform secret_cipher from vault_fields limit 1;
  raise exception 'ECHEC: chiffré lisible via API';
exception when insufficient_privilege then raise notice 'OK  colonne chiffrée illisible via l''API';
end $$;
do $$ declare v text; begin
  v := vault_reveal((select id from vault_fields where label = 'Mot de passe admin'), 'reveal');
  if v <> 'S3cr3t-Lox!' then raise exception 'ECHEC: déchiffrement %', v; end if;
  raise notice 'OK  révélation : secret déchiffré pour le Co-Gérant';
end $$;
-- Modification sans retaper le secret : il est conservé
select vault_save_entry(jsonb_build_object('id', :'entry_id', 'site_id', '50000000-0000-0000-0000-000000000001', 'category', 'loxone',
  'title', 'Miniserver Gen 2 — Villa Cocody', 'fields',
  (select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'is_secret', is_secret, 'value', case when is_secret then null else value_text end) order by position)
     from vault_fields where entry_id = :'entry_id')));
do $$ begin
  if vault_reveal((select id from vault_fields where label = 'Mot de passe admin'), 'copy') <> 'S3cr3t-Lox!' then raise exception 'ECHEC: secret perdu'; end if;
  if (select count(*) from vault_access_log) <> 2 then raise exception 'ECHEC: journal des accès'; end if;
  raise notice 'OK  secret conservé à la modification ; révélation et copie journalisées';
end $$;
select kind, title, subtitle from global_search('504F94');

-- ===== INTÉGRATEUR sans autorisation, puis avec
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000b';
do $$ begin
  if (select count(*) from vault_entries) > 0 then raise exception 'ECHEC: intégrateur non autorisé voit le coffre'; end if;
  perform vault_reveal((select id from vault_fields limit 1));
  raise exception 'ECHEC: reveal';
exception when raise_exception then
  if sqlerrm like 'ECHEC%' then raise; end if; raise notice 'OK  intégrateur sans autorisation : coffre-fort fermé';
end $$;
reset role;
update profiles set vault_access = true where id = 'e0000000-0000-0000-0000-00000000000b';
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000b';
do $$ begin
  if (select count(*) from vault_entries) <> 1 then raise exception 'ECHEC: intégrateur autorisé'; end if;
  if (select count(*) from quotes) > 0 then raise exception 'ECHEC: intégrateur voit la facturation'; end if;
  if (select count(*) from vault_access_log) <> 0 then raise exception 'ECHEC: intégrateur voit le journal des autres'; end if;
  raise notice 'OK  intégrateur autorisé : coffre-fort ouvert, pas de facturation, journal limité à ses accès';
end $$;

-- ===== COMMERCIAL : jamais le coffre ; devis → facture → acomptes → avoir
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000c';
do $$ begin
  if (select count(*) from vault_entries) > 0 or (select count(*) from global_search('504F94') where kind = 'acces') > 0 then
    raise exception 'ECHEC: commercial voit le coffre';
  end if;
  raise notice 'OK  commercial : coffre-fort invisible (y compris dans la recherche)';
end $$;
insert into quotes (id, doc_type, client_id, site_id, title) values
  ('a0000000-0000-0000-0000-000000000001', 'devis', 'c0000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 'Domotique Loxone — Villa Cocody');
insert into quote_items (quote_id, position, label, quantity, unit_price_ht) values
  ('a0000000-0000-0000-0000-000000000001', 1, 'Miniserver Loxone Gen. 2', 1, 450000),
  ('a0000000-0000-0000-0000-000000000001', 2, 'Programmation et paramétrage', 3, 150000);
select number, total_ttc, valid_until is not null as validite, (select count(*) from installments where quote_id = q.id) as echeances from quotes q;
select quote_to_invoice('a0000000-0000-0000-0000-000000000001') as inv \gset
update invoices set status = 'emise' where id = :'inv';
select number, total_ttc, (select string_agg(label || ' ' || pct, ' | ' order by position) from installments where invoice_id = i.id) from invoices i;
insert into payments (invoice_id, installment_id, amount, method)
select :'inv', id, 450000, 'virement' from installments where invoice_id = :'inv' and position = 1;
do $$ begin
  if (select payment_status from invoices) <> 'partiel' then raise exception 'ECHEC: statut partiel'; end if;
  update invoices set total_ttc = 1;
  raise exception 'ECHEC: facture modifiable';
exception when raise_exception then
  if sqlerrm like 'ECHEC%' then raise; end if; raise notice 'OK  facture émise figée, acompte 50 %% encaissé (statut partiel)';
end $$;
select invoice_to_credit_note(:'inv') as cn \gset
update credit_notes set reason = 'Geste commercial' where id = :'cn';
do $$ begin
  update credit_notes set status = 'emis' where reason <> '';
  raise exception 'ECHEC: commercial émet un avoir';
exception when raise_exception then
  if sqlerrm like 'ECHEC%' then raise; end if; raise notice 'OK  émission d''avoir réservée au Co-Gérant';
end $$;

-- ===== Journal d'audit et KPIs
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
select log_login();
select dashboard_kpis();
do $$ begin
  if not exists (select 1 from audit_log where action = 'LOGIN') or not exists (select 1 from audit_log where action = 'ISSUE') then
    raise exception 'ECHEC: audit';
  end if;
  if exists (select 1 from audit_log where changes::text like '%S3cr3t%') then raise exception 'ECHEC: secret dans l''audit'; end if;
  raise notice 'OK  audit : connexions, émissions ; aucun secret dans le journal';
end $$;
reset role;

-- ===== Photos : posées par le Co-Gérant uniquement ; image absente du journal
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
update profiles set avatar = 'data:image/jpeg;base64,AAAA' where id = 'e0000000-0000-0000-0000-00000000000b';
update clients set notes = 'test audit' where id = 'c0000000-0000-0000-0000-000000000001';
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000c';
update profiles set avatar = 'data:image/jpeg;base64,BBBB' where id = 'e0000000-0000-0000-0000-00000000000c';
reset role;
do $$ begin
  if (select avatar from profiles where id = 'e0000000-0000-0000-0000-00000000000b') is null then raise exception 'ECHEC: photo admin'; end if;
  if (select avatar from profiles where id = 'e0000000-0000-0000-0000-00000000000c') is not null then raise exception 'ECHEC: commercial a changé sa photo'; end if;
  if exists (select 1 from audit_log where changes::text like '%base64%') then raise exception 'ECHEC: image dans l''audit'; end if;
  if not exists (select 1 from audit_log where changes ? 'photo') then raise exception 'ECHEC: changement de photo non tracé'; end if;
  raise notice 'OK  photos : Co-Gérant seul, changement tracé sans l''image';
end $$;

-- ===== Plusieurs sites par client ; document limité aux sites de son client
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
insert into clients (id, type, name) values ('c0000000-0000-0000-0000-0000000000f1', 'particulier', 'Client multi-sites');
insert into sites (client_id, name) values ('c0000000-0000-0000-0000-0000000000f1', 'Villa Cocody'), ('c0000000-0000-0000-0000-0000000000f1', 'Villa Assinie');
do $$ begin
  if (select count(*) from sites where client_id = 'c0000000-0000-0000-0000-0000000000f1') <> 2 then raise exception 'ECHEC: multi-sites'; end if;
  insert into quotes (client_id, site_id) values ('c0000000-0000-0000-0000-0000000000f1', (select id from sites where name = 'Villa Assinie'));
  begin
    insert into quotes (client_id, site_id) select 'c0000000-0000-0000-0000-000000000001', id from sites where name = 'Villa Cocody' and client_id = 'c0000000-0000-0000-0000-0000000000f1';
    raise exception 'ECHEC: devis sur le site d''un autre client';
  exception when check_violation then null;
  end;
  raise notice 'OK  plusieurs sites par client ; devis limité aux sites du client';
end $$;
reset role;

-- ===== Plusieurs solutions par site
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
insert into sites (client_id, name, solutions) values ('c0000000-0000-0000-0000-0000000000f1', 'Villa Bingerville', '{loxone,wifi,videosurveillance,wifi}');
update sites set status = 'service' where name = 'Villa Bingerville';
do $$ declare k jsonb := dashboard_kpis(); begin
  if (select solutions from sites where name = 'Villa Bingerville') <> '{loxone,wifi,videosurveillance}' then raise exception 'ECHEC: solutions'; end if;
  if (select platform from sites where name = 'Villa Bingerville') <> 'loxone' then raise exception 'ECHEC: solution principale'; end if;
  if (k -> 'sites_by_platform' ->> 'videosurveillance')::int < 1 then raise exception 'ECHEC: KPI solutions'; end if;
  if not exists (select 1 from global_search('videosurv') where title = 'Villa Bingerville') then raise exception 'ECHEC: recherche solution'; end if;
  update sites set platform = 'gsm' where name = 'Villa Bingerville';
  if (select solutions from sites where name = 'Villa Bingerville') <> '{gsm}' then raise exception 'ECHEC: compat platform'; end if;
  raise notice 'OK  plusieurs solutions par site (sans doublon, KPI, recherche, compatibilité)';
end $$;
reset role;

-- ===== Supervision temps réel
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000c';   -- commercial
do $$ begin
  perform monitor_issue_token((select id from sites where name = 'Villa Bingerville'));
  raise exception 'ECHEC: commercial a créé une clé';
exception when raise_exception then
  if sqlerrm like 'ECHEC%' then raise; end if;
end $$;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';   -- Co-Gérant
select monitor_issue_token((select id from sites where name = 'Villa Bingerville')) as tok \gset
reset role;
do $$ begin
  if exists (select 1 from audit_log where changes::text like '%elife_%') then raise exception 'ECHEC: clé dans l''audit'; end if;
  if (select token_hash from site_monitors limit 1) like 'elife_%' then raise exception 'ECHEC: clé en clair'; end if;
end $$;
-- signal de vie ; toute donnée ou alarme envoyée par le site est ignorée (confidentialité)
select monitor_ingest(:'tok', 'heartbeat', p_data => '{"temperature": 24.5}');
select monitor_ingest(:'tok', 'event', 'critical', 'alarm', 'Alarme intrusion déclenchée');
select monitor_ingest('mauvaise-cle', 'heartbeat') ->> 'ok' as mauvaise_cle \gset
do $$ declare st record; begin
  select * into st from site_live_status;
  if st.state <> 'en_ligne' or st.data <> '{}'::jsonb then raise exception 'ECHEC: état %', st; end if;
  if exists (select 1 from site_events where source = 'site') then raise exception 'ECHEC: événement client conservé'; end if;
  if (select count(*) from site_events where kind = 'online') <> 1 then raise exception 'ECHEC: premier signal'; end if;
end $$;
\if :mauvaise_cle
  do $$ begin raise exception 'ECHEC: mauvaise clé acceptée'; end $$;
\endif
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000c';   -- commercial : ne voit rien
do $$ begin
  if exists (select 1 from site_events) or exists (select 1 from site_live_status) then raise exception 'ECHEC: commercial voit la supervision'; end if;
  begin perform monitor_ingest('x', 'heartbeat'); raise exception 'ECHEC: ingestion depuis l''application';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000b';   -- intégrateur
do $$ begin
  if exists (select 1 from information_schema.column_privileges where table_name = 'site_monitors' and column_name = 'token_hash' and grantee = 'authenticated') then
    raise exception 'ECHEC: empreinte lisible';
  end if;
end $$;
reset role;
-- second système sur le même site (Loxone) : état indépendant
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
select monitor_issue_token((select id from sites where name = 'Villa Bingerville'), 'loxone') as tok_lox \gset
reset role;
do $$ begin
  if (select count(*) from site_monitors) <> 2 then raise exception 'ECHEC: 2 systèmes attendus'; end if;
  if (select state from site_live_status l join site_monitors m on m.id = l.monitor_id where m.system = 'loxone') <> 'inconnu'
     or (select state from site_live_status l join site_monitors m on m.id = l.monitor_id where m.system = 'home_assistant') <> 'en_ligne' then
    raise exception 'ECHEC: états non séparés';
  end if;
end $$;
select monitor_ingest(:'tok_lox', 'heartbeat');
delete from site_monitors where system = 'loxone';
-- silence prolongé → hors ligne, puis retour en ligne
update site_live_status set last_seen_at = now() - interval '20 minutes';
select private.monitor_sweep() as balayes \gset
select monitor_ingest(:'tok', 'heartbeat');
do $$ begin
  if (select count(*) from site_events where kind = 'offline') <> 1 then raise exception 'ECHEC: hors ligne'; end if;
  if (select count(*) from site_events where title = 'Home Assistant : retour en ligne') <> 1 then raise exception 'ECHEC: retour en ligne'; end if;
  if exists (select 1 from site_events where kind = 'offline' and acknowledged_at is null) then raise exception 'ECHEC: incident hors ligne non clos'; end if;
  if (select state from site_live_status) <> 'en_ligne' then raise exception 'ECHEC: état après retour'; end if;
  raise notice 'OK  supervision par système (Home Assistant / Loxone séparés) : clé hachée, en ligne / hors ligne uniquement, retour, droits';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000b';   -- intégrateur : ne peut pas retirer
delete from site_monitors;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
do $$ begin
  if (select count(*) from site_monitors) <> 1 then raise exception 'ECHEC: intégrateur a retiré la supervision'; end if;
  delete from site_monitors;
  if exists (select 1 from site_events) or exists (select 1 from site_live_status) then raise exception 'ECHEC: retrait incomplet'; end if;
  raise notice 'OK  retrait de la supervision (Co-Gérant) : état et historique effacés';
end $$;
reset role;

-- ===== Chantiers & interventions : toute l'équipe
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000c';   -- commercial : crée une demande
insert into interventions (site_id, type, title, description, requested_by)
values ((select id from sites where name = 'Villa Cocody' limit 1), 'modification', 'Ajout de 2 scènes éclairage', 'Le client souhaite une scène « Dîner »', 'M. Koné')
returning id as int_id \gset
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000b';   -- intégrateur : planifie, matériel, note
update interventions set status = 'planifie', planned_start = current_date + 2, planned_end = current_date + 3,
  assignees = array['e0000000-0000-0000-0000-00000000000b']::uuid[] where id = :'int_id';
insert into intervention_materials (intervention_id, label, quantity) values (:'int_id', 'Touch Pure Flex', 2), (:'int_id', 'Câble 4x0,8', 25);
insert into intervention_notes (intervention_id, body) values (:'int_id', 'Prévoir l''escabeau, plafond à 3,20 m');
do $$ begin
  begin
    insert into intervention_notes (intervention_id, author_id, body)
    values ((select id from interventions limit 1), 'e0000000-0000-0000-0000-00000000000a', 'usurpation');
    raise exception 'ECHEC: note au nom d''un autre';
  exception when insufficient_privilege then null; end;
  delete from interventions;   -- refusé (RLS) : rien ne se passe
  if (select count(*) from interventions) <> 1 then raise exception 'ECHEC: intégrateur a supprimé'; end if;
end $$;
update interventions set status = 'termine' where id = :'int_id';
do $$ declare r record; begin
  select * into r from interventions;
  if r.number not like 'INT-%-0001' then raise exception 'ECHEC: numéro %', r.number; end if;
  if r.completed_at is null then raise exception 'ECHEC: date de fin'; end if;
  if (select count(*) from intervention_notes where body like 'Statut :%') <> 2 then raise exception 'ECHEC: notes de statut'; end if;
  if (select count(*) from intervention_materials) <> 2 then raise exception 'ECHEC: matériel'; end if;
  update interventions set number = 'X' ;
  if (select number from interventions) = 'X' then raise exception 'ECHEC: numéro modifiable'; end if;
  raise notice 'OK  chantiers & interventions : création par toute l''équipe, matériel, notes, statuts, numéro INT';
end $$;
reset role;

-- ===== Redémarrage à distance de Home Assistant (jeton chiffré, jamais lisible par l'application)
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
select monitor_issue_token((select id from sites where name = 'Villa Bingerville'), 'home_assistant') is not null as ok_cle \gset
select id as mon from site_monitors where system = 'home_assistant' \gset
select monitor_set_remote(:'mon', 'https://abcd1234.ui.nabu.casa/', 'eyJhbGciOiJIUzI1NiJ9.jeton-de-test-tres-long');
do $$ begin
  begin perform monitor_set_remote((select id from site_monitors limit 1), 'https://192.168.1.10:8123', 'eyJhbGciOiJIUzI1NiJ9.jeton-de-test-tres-long');
    raise exception 'ECHEC: adresse locale acceptée';
  exception when raise_exception then if sqlerrm like 'ECHEC%' then raise; end if; end;
  begin perform token_cipher from monitor_remote_access; raise exception 'ECHEC: jeton chiffré lisible';
  exception when insufficient_privilege then null; end;
  if (select base_url from monitor_remote_access) <> 'https://abcd1234.ui.nabu.casa' then raise exception 'ECHEC: adresse'; end if;
  begin perform monitor_command_prepare((select id from site_monitors limit 1), 'e0000000-0000-0000-0000-00000000000a', 'restart');
    raise exception 'ECHEC: préparation depuis l''application';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare r jsonb; begin
  begin perform monitor_command_prepare((select id from site_monitors where system = 'home_assistant'), 'e0000000-0000-0000-0000-00000000000c', 'restart');
    raise exception 'ECHEC: commercial a redémarré';
  exception when raise_exception then if sqlerrm like 'ECHEC%' then raise; end if; end;
  begin perform monitor_command_prepare((select id from site_monitors where system = 'home_assistant'), 'e0000000-0000-0000-0000-00000000000b', 'shell');
    raise exception 'ECHEC: commande arbitraire';
  exception when raise_exception then if sqlerrm like 'ECHEC%' then raise; end if; end;
  r := monitor_command_prepare((select id from site_monitors where system = 'home_assistant'), 'e0000000-0000-0000-0000-00000000000b', 'restart');
  if r ->> 'token' <> 'eyJhbGciOiJIUzI1NiJ9.jeton-de-test-tres-long' or r ->> 'url' <> 'https://abcd1234.ui.nabu.casa' then raise exception 'ECHEC: déchiffrement'; end if;
  if not exists (select 1 from site_events where kind = 'restart' and title like '%Intégrateur%') then raise exception 'ECHEC: trace'; end if;
  if exists (select 1 from audit_log where changes::text like '%jeton-de-test%') then raise exception 'ECHEC: jeton dans l''audit'; end if;
  raise notice 'OK  redémarrage HA : jeton chiffré et illisible, adresse locale refusée, intégrateur seul, commande unique, trace';
end $$;

-- ===== Routeurs pilotés via Home Assistant (bouton de redémarrage uniquement)
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
select monitor_router_save((select id from site_monitors where system = 'home_assistant'), null, 'ASUS TUF-AX4200', 'button.TUF_AX4200_reboot') as rt \gset
do $$ begin
  begin perform monitor_router_save((select id from site_monitors where system = 'home_assistant'), null, 'X', 'switch.lumiere_salon');
    raise exception 'ECHEC: entité non bouton acceptée';
  exception when raise_exception then if sqlerrm like 'ECHEC%' then raise; end if; end;
  begin perform monitor_router_save((select id from site_monitors where system = 'home_assistant'), null, 'Doublon', 'button.tuf_ax4200_reboot');
    raise exception 'ECHEC: doublon accepté';
  exception when raise_exception then if sqlerrm like 'ECHEC%' then raise; end if; end;
  if (select entity_id from monitor_routers) <> 'button.tuf_ax4200_reboot' then raise exception 'ECHEC: entité normalisée'; end if;
  begin perform monitor_router_prepare((select id from monitor_routers), 'e0000000-0000-0000-0000-00000000000a');
    raise exception 'ECHEC: préparation routeur depuis l''application';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000c';
do $$ begin
  if exists (select 1 from monitor_routers) then raise exception 'ECHEC: commercial voit les routeurs'; end if;
  begin perform monitor_router_save((select id from site_monitors where system = 'home_assistant'), null, 'Pirate', 'button.x_reboot');
    raise exception 'ECHEC: commercial ajoute un routeur';
  exception when raise_exception then if sqlerrm like 'ECHEC%' then raise; end if; end;
end $$;
reset role;
do $$ declare r jsonb; begin
  begin perform monitor_router_prepare((select id from monitor_routers), 'e0000000-0000-0000-0000-00000000000c');
    raise exception 'ECHEC: commercial redémarre le routeur';
  exception when raise_exception then if sqlerrm like 'ECHEC%' then raise; end if; end;
  r := monitor_router_prepare((select id from monitor_routers), 'e0000000-0000-0000-0000-00000000000b');
  if r ->> 'entity_id' <> 'button.tuf_ax4200_reboot' or r ->> 'url' <> 'https://abcd1234.ui.nabu.casa' then raise exception 'ECHEC: préparation routeur'; end if;
  if not exists (select 1 from site_events where kind = 'router_reboot' and title like 'ASUS TUF-AX4200 : redémarrage demandé par %') then raise exception 'ECHEC: trace routeur'; end if;
  perform monitor_router_result((select id from monitor_routers), 'entité introuvable');
  if not exists (select 1 from site_events where kind = 'router_reboot_failed') then raise exception 'ECHEC: trace échec'; end if;
  raise notice 'OK  routeurs : bouton uniquement, entité normalisée, doublon refusé, intégrateur seul, trace';
end $$;

-- ===== Rôle Électricien : uniquement ses interventions, relevé d'inspection
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
 ('e0000000-0000-0000-0000-0000000000e1','elec@e-life.ci','{"role":"electricien"}','{"full_name":"Électricien"}');
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
insert into interventions (site_id, type, title, assignees) values
 ((select id from sites where name = 'Villa Cocody' limit 1), 'inspection', 'Inspection tableau électrique', array['e0000000-0000-0000-0000-0000000000e1']::uuid[])
returning id as insp_id \gset
insert into interventions (site_id, type, title) values ((select id from sites where name = 'Villa Bingerville'), 'installation', 'Chantier non attribué');
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-0000000000e1';
do $$ begin
  if (select count(*) from interventions) <> 1 then raise exception 'ECHEC: l''électricien voit % interventions', (select count(*) from interventions); end if;
  if (select count(*) from sites) <> 1 or (select count(*) from clients) <> 1 then raise exception 'ECHEC: sites/clients visibles'; end if;
  if exists (select 1 from quotes) or exists (select 1 from invoices) or exists (select 1 from vault_entries) or exists (select 1 from site_monitors) then
    raise exception 'ECHEC: électricien voit devis / factures / coffre / supervision';
  end if;
end $$;
insert into inspection_items (intervention_id, category, action, poles, rating_a, sensitivity_ma, diff_type, location, quantity, urgency, photo)
values (:'insp_id', 'differentiel', 'remplacer', '2P', 40, 30, 'A', 'Tableau principal', 1, 'danger', 'data:image/jpeg;base64,AAAA'),
       (:'insp_id', 'alim_camera', 'creer', null, null, null, null, 'Portail', 2, 'normale', null);
update interventions set status = 'en_cours', title = 'piraté', assignees = '{}' where id = :'insp_id';
do $$ begin
  if (select title from interventions) <> 'Inspection tableau électrique' or (select status from interventions) <> 'en_cours'
     or cardinality((select assignees from interventions)) <> 1 then raise exception 'ECHEC: électricien a modifié autre chose que le statut'; end if;
  begin insert into clients (type, name) values ('particulier', 'X'); raise exception 'ECHEC: électricien crée un client';
  exception when insufficient_privilege then null; end;
end $$;
insert into inspection_reports (intervention_id, overall, observations, submitted_at) values (:'insp_id', 'danger', 'Différentiel HS', now());
do $$ begin
  if (select status from interventions) <> 'en_attente' then raise exception 'ECHEC: intervention non en attente de validation'; end if;
  if not exists (select 1 from intervention_notes where body like 'Relevé d''inspection envoyé pour validation : 2 point(s)%DANGER%') then raise exception 'ECHEC: note d''envoi'; end if;
  -- correction possible après envoi, tant que ce n'est pas validé
  insert into inspection_items (intervention_id, category) values ((select id from interventions), 'prise');
  if not exists (select 1 from intervention_notes where body like 'Relevé corrigé%') then raise exception 'ECHEC: note de correction'; end if;
  update inspection_reports set validated_at = now();   -- tentative d'auto-validation : ignorée
  if (select validated_at from inspection_reports) is not null then raise exception 'ECHEC: auto-validation'; end if;
  begin perform inspection_validate((select id from interventions)); raise exception 'ECHEC: électricien valide';
  exception when raise_exception then if sqlerrm like 'ECHEC%' then raise; end if; end;
end $$;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
select inspection_request_correction(:'insp_id', 'Préciser le calibre du différentiel');
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-0000000000e1';
update inspection_reports set submitted_at = now(), labor_cost = 85000 where intervention_id = :'insp_id';
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
select inspection_validate(:'insp_id');
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-0000000000e1';
do $$ begin
  if (select status from interventions) <> 'a_planifier' or (select validated_at from inspection_reports) is null then raise exception 'ECHEC: validation (statut %)', (select status from interventions); end if;
  if (select priority from interventions) <> 'urgente' then raise exception 'ECHEC: danger non répercuté'; end if;
  if (select contractor_cost from interventions) <> 85000 then raise exception 'ECHEC: coût électricien'; end if;
  if not exists (select 1 from intervention_materials where label = 'Différentiel 2P 40 A 30 mA type A') then raise exception 'ECHEC: matériel du relevé %', (select string_agg(label, ' / ') from intervention_materials); end if;
  begin insert into inspection_items (intervention_id, category) values ((select id from interventions), 'prise');
    raise exception 'ECHEC: ajout après validation';
  exception when insufficient_privilege then null; end;
  update interventions set status = 'termine';     -- travaux réalisés par l'électricien
  if (select status from interventions) <> 'termine' then raise exception 'ECHEC: clôture des travaux par l''électricien'; end if;
end $$;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
do $$ begin
  if (select count(*) from inspection_items) <> 3 then raise exception 'ECHEC: bureau ne voit pas le relevé'; end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from audit_log where changes::text like '%data:image%') then raise exception 'ECHEC: photo dans l''audit'; end if;
  raise notice 'OK  électricien : ses interventions seulement, statut seul, relevé corrigeable jusqu''à validation, validation / correction par le Co-Gérant, photo hors audit';
end $$;

-- ===== Mot de passe temporaire : levé dès que le mot de passe est changé
update profiles set must_change_password = true where id = 'e0000000-0000-0000-0000-0000000000e1';
update auth.users set encrypted_password = 'nouveau-hash' where id = 'e0000000-0000-0000-0000-0000000000e1';
do $$ begin
  if (select must_change_password from profiles where id = 'e0000000-0000-0000-0000-0000000000e1') then raise exception 'ECHEC: drapeau non levé'; end if;
  raise notice 'OK  mot de passe temporaire : obligation levée au changement de mot de passe';
end $$;

-- ===== Technicien réseau & vidéo : mêmes droits que l'électricien, relevé réseau
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
 ('e0000000-0000-0000-0000-0000000000e2','reseau@e-life.ci','{"role":"technicien_reseau"}','{"full_name":"Technicien réseau"}');
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
insert into interventions (site_id, type, title, assignees) values
 ((select id from sites where name = 'Villa Cocody' limit 1), 'releve_reseau', 'Câblage caméras portail', array['e0000000-0000-0000-0000-0000000000e2']::uuid[])
returning id as res_id \gset
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-0000000000e2';
insert into inspection_items (intervention_id, category, action, spec, quantity) values (:'res_id', 'cable_reseau', 'creer', 'Cat 6 extérieur', 40), (:'res_id', 'camera', 'creer', 'Bullet PoE', 2);
insert into inspection_reports (intervention_id, overall, labor_cost, submitted_at) values (:'res_id', 'travaux_a_prevoir', 60000, now());
do $$ begin
  if (select count(*) from interventions) <> 1 or (select count(*) from vault_entries) > 0 then raise exception 'ECHEC: technicien réseau voit trop'; end if;
end $$;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
select inspection_validate(:'res_id');
reset role;
do $$ begin
  if not exists (select 1 from intervention_materials where label = 'Câble réseau Cat 6 extérieur' and unit = 'm' and quantity = 40) then raise exception 'ECHEC: matériel réseau'; end if;
  if (select contractor_cost from interventions where type = 'releve_reseau') <> 60000 then raise exception 'ECHEC: coût technicien'; end if;
  raise notice 'OK  technicien réseau & vidéo : ses interventions, relevé réseau (câble en m, caméras), validation, coût';
end $$;

-- ===== Notifications email : nouvelles personnes attribuées uniquement
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
insert into interventions (site_id, type, title, assignees) values
 ((select id from sites where name = 'Villa Cocody' limit 1), 'depannage', 'Test notification', array['e0000000-0000-0000-0000-0000000000e1','e0000000-0000-0000-0000-00000000000a']::uuid[])
returning id as notif_id \gset
update interventions set assignees = array['e0000000-0000-0000-0000-0000000000e1','e0000000-0000-0000-0000-0000000000e2']::uuid[] where id = :'notif_id';
update interventions set title = 'Test notification (modifié)' where id = :'notif_id';
do $$ begin
  begin perform 1 from notification_outbox; exception when others then raise exception 'ECHEC: lecture admin'; end;
end $$;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-0000000000e1';
do $$ begin
  if exists (select 1 from notification_outbox) then raise exception 'ECHEC: électricien lit la file'; end if;
end $$;
reset role;
do $$ declare v uuid := (select id from interventions where title like 'Test notification%'); begin
  if (select count(*) from notification_outbox where intervention_id = v) <> 2 then raise exception 'ECHEC: % notifications', (select count(*) from notification_outbox where intervention_id = v); end if;
  if exists (select 1 from notification_outbox where intervention_id = v and recipient_id = 'e0000000-0000-0000-0000-00000000000a') then raise exception 'ECHEC: notifié soi-même'; end if;
  if (select count(*) from notification_outbox where intervention_id = v and recipient_id = 'e0000000-0000-0000-0000-0000000000e1') <> 1 then raise exception 'ECHEC: doublon'; end if;
  raise notice 'OK  notifications email : nouvelles personnes attribuées seulement, pas à soi-même, file réservée au Co-Gérant';
end $$;

-- ===== Notification au Co-Gérant : relevé envoyé, puis renvoyé après correction
select id as rel_id from interventions where title like 'Test notification%' \gset
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-0000000000e1';
insert into inspection_reports (intervention_id, overall, submitted_at) values (:'rel_id', 'conforme', now());
update inspection_reports set observations = 'RAS' where intervention_id = :'rel_id';
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-00000000000a';
select inspection_request_correction(:'rel_id', 'Ajoutez une photo du tableau');
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-0000000000e1';
update inspection_reports set submitted_at = now() where intervention_id = :'rel_id';
reset role;
do $$ declare v uuid := (select id from interventions where title like 'Test notification%'); n int; a int; begin
  select count(*) into a from profiles where role = 'admin' and is_active;
  select count(*) into n from notification_outbox where kind = 'report_submitted' and intervention_id = v;
  if n <> 2 * a then raise exception 'ECHEC: % emails Co-Gérant pour % Co-Gérant(s)', n, a; end if;
  if exists (select 1 from notification_outbox where kind = 'report_submitted' and intervention_id = v and actor_id is distinct from 'e0000000-0000-0000-0000-0000000000e1') then raise exception 'ECHEC: auteur'; end if;
  if not exists (select 1 from notify_claim(100) where kind = 'report_submitted' and resubmitted and not skip) then raise exception 'ECHEC: renvoi non signalé'; end if;
  raise notice 'OK  notification Co-Gérant : relevé envoyé et renvoyé après correction, pas sur simple modification';
end $$;
