// Edge Function « site-command » — redémarrage à distance de Home Assistant.
// Appelée par l'application (utilisateur connecté). Le serveur vérifie les droits (Co-Gérant /
// intégrateur), déchiffre l'adresse et le jeton administrateur du Home Assistant, puis appelle
// UNIQUEMENT le service « homeassistant.restart ». Le jeton n'est jamais renvoyé au navigateur.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  })
  const jwt = req.headers.get('Authorization')?.replace('Bearer ', '')
  if (!jwt) return json(401, { error: 'Non authentifié' })
  const { data: caller, error: callerErr } = await admin.auth.getUser(jwt)
  if (callerErr || !caller.user) return json(401, { error: 'Session invalide' })

  let body: { monitor_id?: string; command?: string }
  try { body = await req.json() } catch { return json(400, { error: 'Requête invalide' }) }
  if (!body.monitor_id || body.command !== 'restart') return json(400, { error: 'Commande non autorisée' })

  const { data: access, error } = await admin.rpc('monitor_command_prepare', {
    p_monitor: body.monitor_id, p_user: caller.user.id, p_command: 'restart'
  })
  if (error) return json(403, { error: error.message })
  const { url, token } = access as { url: string; token: string }

  const fail = async (message: string, status = 502) => {
    await admin.rpc('monitor_command_result', { p_monitor: body.monitor_id, p_ok: false, p_message: message })
    return json(status, { error: message })
  }
  try {
    const res = await fetch(`${url}/api/services/homeassistant/restart`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}',
      redirect: 'error',
      signal: AbortSignal.timeout(20_000)
    })
    if (res.status === 401 || res.status === 403) return await fail('jeton refusé par Home Assistant')
    if (!res.ok) return await fail(`réponse ${res.status} de Home Assistant`)
    return json(200, { ok: true })
  } catch (e) {
    const msg = (e as Error).name === 'TimeoutError' ? 'Home Assistant ne répond pas' : 'Home Assistant injoignable'
    return await fail(msg)
  }
})
