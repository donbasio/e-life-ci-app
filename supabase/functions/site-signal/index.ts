// Edge Function « site-signal » — signal de vie des installations clientes (supervision en ligne / hors ligne).
// Appelée par Home Assistant (rest_command) ou Loxone (sortie virtuelle), SANS compte utilisateur :
// l'authentification se fait par la clé propre au site (vérifiée par empreinte SHA-256 en base).
// Confidentialité : seul le fait que le site « répond » est enregistré. Aucune donnée de la maison
// (températures, consommations, alarmes…) n'est lue, transmise ni conservée.
//
//   POST /functions/v1/site-signal     en-tête  x-site-token: elife_…
//   GET  /functions/v1/site-signal?t=elife_…
import { createClient } from 'npm:@supabase/supabase-js@2'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'POST') return json(405, { ok: false, error: 'méthode non autorisée' })
  const token = req.headers.get('x-site-token') ?? new URL(req.url).searchParams.get('t')
  if (!token || !token.startsWith('elife_') || token.length > 100) return json(401, { ok: false, error: 'clé manquante' })
  // le corps éventuel n'est jamais lu

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  })
  const { data, error } = await admin.rpc('monitor_ingest', { p_token: token, p_type: 'heartbeat' })
  if (error) return json(500, { ok: false, error: 'erreur serveur' })
  const r = data as { ok: boolean; error?: string }
  return json(r.ok ? 200 : r.error === 'clé inconnue' ? 401 : 403, r)
})
