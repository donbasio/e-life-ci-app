// Edge Function « notify » — envoi des emails de notification E-LIFE (SMTP support@e-life.ci).
// Réveillée par la base (pg_net) sans données : elle relit elle-même la file notification_outbox,
// construit chaque email côté serveur et l'envoie. Aucun paramètre de l'appelant n'est utilisé,
// l'appel est donc sans risque même sans authentification.
// Secrets attendus : SMTP_PASSWORD (obligatoire) ; SMTP_HOST, SMTP_PORT, SMTP_USER (facultatifs).
import { createClient } from 'npm:@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@6.9.16'

const APP = 'https://app.e-life.ci'
const FIELD = ['electricien', 'technicien_reseau']
const TYPE: Record<string, string> = {
  inspection: 'Inspection Électrique', releve_reseau: 'Relevé Réseau & Vidéo', installation: 'Nouvelle Installation',
  modification: 'Demande de Modification', maintenance: 'Maintenance', depannage: 'Dépannage', visite: 'Visite / Étude'
}
const PRIORITY: Record<string, string> = { basse: 'Basse', normale: 'Normale', haute: 'Haute', urgente: 'Urgente' }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const date = (d: string | null) => d
  ? new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'))
  : 'date à confirmer'

Deno.serve(async () => {
  const password = Deno.env.get('SMTP_PASSWORD')
  if (!password) return new Response(JSON.stringify({ error: 'SMTP_PASSWORD manquant' }), { status: 503 })
  const user = Deno.env.get('SMTP_USER') ?? 'support@e-life.ci'
  const transport = nodemailer.createTransport({
    host: Deno.env.get('SMTP_HOST') ?? 'mail.e-life.ci',
    port: Number(Deno.env.get('SMTP_PORT') ?? 465),
    secure: true,
    auth: { user, pass: password }
  })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  })
  const { data: batch, error } = await db.rpc('notify_claim', { p_limit: 20 })
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 })

  let sent = 0
  for (const n of (batch ?? []) as { id: number; recipient_id: string; intervention_id: string; actor_id: string | null }[]) {
    try {
      const [{ data: to }, { data: it }, { data: actor }] = await Promise.all([
        db.from('profiles').select('full_name, email, role, is_active').eq('id', n.recipient_id).single(),
        db.from('interventions').select('id, number, title, type, priority, status, planned_start, sites(name, address, city)').eq('id', n.intervention_id).single(),
        n.actor_id ? db.from('profiles').select('full_name').eq('id', n.actor_id).single() : Promise.resolve({ data: null })
      ])
      // plus d'objet à notifier : on clôt sans envoyer
      if (!to?.email || !to.is_active || !it || ['termine', 'annule'].includes(it.status)) {
        await db.from('notification_outbox').update({ sent_at: new Date().toISOString(), last_error: 'sans objet' }).eq('id', n.id)
        continue
      }
      const site = (Array.isArray(it.sites) ? it.sites[0] : it.sites) as { name: string; address: string | null; city: string | null } | null
      const place = [site?.name, site?.address, site?.city].filter(Boolean).join(', ')
      const link = `${APP}/${FIELD.includes(to.role) ? 'mes-interventions' : 'interventions'}/${it.id}`
      const first = (to.full_name ?? '').split(' ')[0]
      const by = (actor as { full_name?: string } | null)?.full_name
      const urgent = it.priority === 'urgente' || it.priority === 'haute'
      const subject = `${urgent ? '[' + PRIORITY[it.priority] + '] ' : ''}Nouvelle intervention — ${TYPE[it.type] ?? it.type} — ${site?.name ?? ''}`.trim()
      const text = [
        `Bonjour ${first},`, '',
        `Une intervention vous a été attribuée${by ? ' par ' + by : ''}.`, '',
        `${it.number ?? ''} · ${it.title}`,
        `Type : ${TYPE[it.type] ?? it.type}`,
        `Lieu : ${place}`,
        `Date prévue : ${date(it.planned_start)}`,
        `Priorité : ${PRIORITY[it.priority] ?? it.priority}`, '',
        `Ouvrir l'intervention : ${link}`, '',
        'E-LIFE Côte d’Ivoire — message automatique, merci de ne pas y répondre.'
      ].join('\n')
      const row = (k: string, v: string) => `<tr><td style="padding:4px 12px 4px 0;color:#64748b">${k}</td><td style="padding:4px 0"><b>${esc(v)}</b></td></tr>`
      const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#0f172a;max-width:560px">
<p>Bonjour ${esc(first)},</p>
<p>Une intervention vous a été attribuée${by ? ' par <b>' + esc(by) + '</b>' : ''}.</p>
<div style="border:1px solid #e2e8f0;border-left:4px solid ${urgent ? '#dc2626' : '#E86C35'};border-radius:8px;padding:14px 16px;margin:16px 0">
<div style="font-size:12px;color:#64748b">${esc(it.number)}</div>
<div style="font-size:17px;font-weight:bold;margin:2px 0 10px">${esc(it.title)}</div>
<table style="border-collapse:collapse;font-size:14px">${row('Type', TYPE[it.type] ?? it.type)}${row('Lieu', place)}${row('Date prévue', date(it.planned_start))}${row('Priorité', PRIORITY[it.priority] ?? it.priority)}</table>
</div>
<p><a href="${link}" style="display:inline-block;background:#E86C35;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold">Ouvrir l’intervention</a></p>
<p style="font-size:12px;color:#94a3b8;margin-top:24px">E-LIFE Côte d’Ivoire — message automatique, merci de ne pas y répondre.</p>
</div>`
      await transport.sendMail({ from: `"E-LIFE Côte d’Ivoire" <${user}>`, to: to.email, subject, text, html })
      await db.from('notification_outbox').update({ sent_at: new Date().toISOString(), last_error: null }).eq('id', n.id)
      sent++
    } catch (e) {
      await db.from('notification_outbox').update({ last_error: String((e as Error).message ?? e).slice(0, 300) }).eq('id', n.id)
    }
  }
  return new Response(JSON.stringify({ sent, pending: (batch?.length ?? 0) - sent }), { headers: { 'Content-Type': 'application/json' } })
})
