// Edge Function « site-command » — commandes à distance via Home Assistant.
// Appelée par l'application (utilisateur connecté). Le serveur vérifie les droits (Co-Gérant /
// intégrateur), déchiffre l'adresse et le jeton administrateur du Home Assistant, puis appelle
// UNIQUEMENT :
//   - « restart »       : le service homeassistant.restart ;
//   - « router_reboot » : l'appui sur le bouton de redémarrage d'un routeur déclaré (button.press).
// Le jeton n'est jamais renvoyé au navigateur.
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

  let body: { monitor_id?: string; router_id?: string; command?: string }
  try { body = await req.json() } catch { return json(400, { error: 'Requête invalide' }) }

  const call = (url: string, token: string, path: string, method = 'POST', payload?: unknown) =>
    fetch(`${url}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: method === 'POST' ? JSON.stringify(payload ?? {}) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(20_000)
    })
  const netError = (e: unknown) => (e as Error).name === 'TimeoutError' ? 'Home Assistant ne répond pas' : 'Home Assistant injoignable'

  // ---- Redémarrage de Home Assistant
  if (body.command === 'restart' && body.monitor_id) {
    const { data: access, error } = await admin.rpc('monitor_command_prepare', {
      p_monitor: body.monitor_id, p_user: caller.user.id, p_command: 'restart'
    })
    if (error) return json(403, { error: error.message })
    const { url, token } = access as { url: string; token: string }
    const fail = async (message: string) => {
      await admin.rpc('monitor_command_result', { p_monitor: body.monitor_id, p_ok: false, p_message: message })
      return json(502, { error: message })
    }
    try {
      const res = await call(url, token, '/api/services/homeassistant/restart')
      if (res.status === 401 || res.status === 403) return await fail('jeton refusé par Home Assistant')
      if (!res.ok) return await fail(`réponse ${res.status} de Home Assistant`)
      return json(200, { ok: true })
    } catch (e) {
      return await fail(netError(e))
    }
  }

  // ---- Redémarrage d'un routeur intégré au Home Assistant (ex. ASUS via AsusRouter)
  if (body.command === 'router_reboot' && body.router_id) {
    const { data: access, error } = await admin.rpc('monitor_router_prepare', { p_router: body.router_id, p_user: caller.user.id })
    if (error) return json(403, { error: error.message })
    const { url, token, entity_id } = access as { url: string; token: string; entity_id: string }
    if (!/^button\.[a-z0-9_]{1,120}$/.test(entity_id)) return json(400, { error: 'Entité invalide' })
    const fail = async (message: string) => {
      await admin.rpc('monitor_router_result', { p_router: body.router_id, p_message: message })
      return json(502, { error: message })
    }
    try {
      // l'entité doit exister dans Home Assistant (message clair sinon)
      const check = await call(url, token, `/api/states/${entity_id}`, 'GET')
      if (check.status === 401 || check.status === 403) return await fail('jeton refusé par Home Assistant')
      if (check.status === 404) return await fail(`entité ${entity_id} introuvable dans Home Assistant`)
      if (!check.ok) return await fail(`réponse ${check.status} de Home Assistant`)
      const state = (await check.json().catch(() => null)) as { state?: string } | null
      if (state?.state === 'unavailable') return await fail('routeur indisponible dans Home Assistant')
      const res = await call(url, token, '/api/services/button/press', 'POST', { entity_id })
      if (!res.ok) return await fail(`réponse ${res.status} de Home Assistant`)
      return json(200, { ok: true })
    } catch (e) {
      return await fail(netError(e))
    }
  }

  return json(400, { error: 'Commande non autorisée' })
})
