-- Solutions principales d'un site : domotique + réseaux & sécurité
alter type public.platform add value if not exists 'wifi' before 'autre';
alter type public.platform add value if not exists 'gsm' before 'autre';
alter type public.platform add value if not exists 'videosurveillance' before 'autre';
