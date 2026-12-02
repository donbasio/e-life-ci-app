-- Nouveau rôle « Électricien » (valeur d'énumération ajoutée seule : elle doit être validée
-- avant d'être utilisée dans les politiques de la migration suivante).
alter type public.el_role add value if not exists 'electricien';
alter type public.intervention_type add value if not exists 'inspection' before 'installation';
