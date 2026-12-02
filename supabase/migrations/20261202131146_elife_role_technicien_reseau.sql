-- Nouveau rôle de terrain « Technicien réseau & vidéo » + relevé réseau / vidéo
-- (valeurs d'énumération seules : elles doivent être validées avant leur utilisation)
alter type public.el_role add value if not exists 'technicien_reseau';
alter type public.intervention_type add value if not exists 'releve_reseau' after 'inspection';
alter type public.inspection_category add value if not exists 'cable_reseau';
alter type public.inspection_category add value if not exists 'prise_rj45';
alter type public.inspection_category add value if not exists 'camera';
alter type public.inspection_category add value if not exists 'switch';
alter type public.inspection_category add value if not exists 'point_acces';
alter type public.inspection_category add value if not exists 'nvr';
alter type public.inspection_category add value if not exists 'baie';
