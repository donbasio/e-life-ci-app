// Edge Function « site-signal » — réception des signaux des installations clientes.
// Appelée par Home Assistant (rest_command) ou Loxone (sortie virtuelle), SANS compte utilisateur :
// l'authentification se fait par la clé propre au site (vérifiée par empreinte SHA-256 en base).
//
//   POST /functions/v1/site-signal          en-tête  x-site-token: elife_…
//        {"type":"heartbeat","data":{"temperature":24.5}}
//        {"type":"event","severity":"critique","kind":"alarm","title":"Alarme intrusion"}
//   GET  /functions/v1/site-signal?t=elife_…&type=heartbeat
//   GET  /functions/v1/site-signal?t=elife_…&type=event&severity=critique&kind=alarm&title=Alarme%20intrusion
//   GET  …&name=temperature&value=<v>        (valeur transmise par Loxone dans « data »)
import { createClient } from 'npm:@supabase/supabase-js@2'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : v == null ? undefined : String(v).slice(0, max))

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'POST') return json(405, { ok: false, error: 'méthode non autorisée' })
  const url = new URL(req.url)
  const q = url.searchParams

  let body: Record<string, unknown> = {}
  if (req.method === 'POST') {
    const raw = await req.text()
    if (raw.length > 8000) return json(413, { ok: false, error: 'message trop long' })
    if (raw.trim()) {
      try {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed
      } catch {
        return json(400, { ok: false, error: 'JSON invalide' })
      }
    }
  }

  const token = req.headers.get('x-site-token') ?? q.get('t') ?? str(body.token, 100)
  if (!token || !token.startsWith('elife_') || token.length > 100) return json(401, { ok: false, error: 'clé manquante' })

  let type = (str(body.type, 20) ?? q.get('type') ?? 'heartbeat').toLowerCase()
  if (type === 'alarm' || type === 'alarme') type = 'event'
  if (type !== 'heartbeat' && type !== 'event') return json(400, { ok: false, error: 'type inconnu' })

  // Valeurs mesurées : objet « data » (POST) ou couple name/value (GET Loxone)
  let data: Record<string, unknown> | null = null
  if (body.data && typeof body.data === 'object' && !Array.isArray(body.data)) data = body.data as Record<string, unknown>
  const name = q.get('name')
  if (name && /^[a-z0-9_\-]{1,40}$/i.test(name)) {
    const raw = q.get('value') ?? ''
    const num = Number(raw.replace(',', '.'))
    data = { ...(data ?? {}), [name]: raw !== '' && Number.isFinite(num) ? num : raw.slice(0, 100) }
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  })
  const { data: res, error } = await admin.rpc('monitor_ingest', {
    p_token: token,
    p_type: type,
    p_severity: str(body.severity, 20) ?? q.get('severity') ?? 'info',
    p_kind: str(body.kind, 40) ?? q.get('kind') ?? (type === 'event' ? 'custom' : null),
    p_title: str(body.title, 160) ?? q.get('title') ?? null,
    p_detail: body.detail && typeof body.detail === 'object' ? body.detail : null,
    p_data: data
  })
  if (error) return json(500, { ok: false, error: 'erreur serveur' })
  const r = res as { ok: boolean; error?: string }
  return json(r.ok ? 200 : r.error === 'clé inconnue' ? 401 : r.error === 'trop d\'événements' ? 429 : 403, r)
})
