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
const OVERALL: Record<string, string> = { conforme: 'Installation Conforme', travaux_a_prevoir: 'Travaux à Prévoir', danger: 'Danger : Intervention Urgente' }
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

  type Row = { id: number; kind: string; overall: string | null; resubmitted: boolean; skip: boolean; email: string | null; full_name: string | null; role: string; number: string | null; title: string;
    type: string; priority: string; planned_start: string | null; site_name: string | null; address: string | null; city: string | null;
    actor_name: string | null; intervention_id: string }
  let sent = 0
  for (const it of (batch ?? []) as Row[]) {
    const n = it
    try {
      // plus d'objet à notifier : on clôt sans envoyer
      if (it.skip || !it.email) {
        await db.from('notification_outbox').update({ sent_at: new Date().toISOString(), last_error: 'sans objet' }).eq('id', n.id)
        continue
      }
      const place = [it.site_name, it.address, it.city].filter(Boolean).join(', ')
      const link = `${APP}/${FIELD.includes(it.role) ? 'mes-interventions' : 'interventions'}/${it.intervention_id}`
      const first = (it.full_name ?? '').split(' ')[0]
      const by = it.actor_name
      const urgent = it.priority === 'urgente' || it.priority === 'haute'
      const report = it.kind === 'report_submitted'
      const subject = report
        ? `${it.resubmitted ? 'Relevé corrigé' : 'Relevé'} à valider — ${it.number ?? ''} — ${it.site_name ?? ''}`
        : `${urgent ? '[' + PRIORITY[it.priority] + '] ' : ''}Nouvelle intervention — ${TYPE[it.type] ?? it.type} — ${it.site_name ?? ''}`.trim()
      const intro = report
        ? `${by ?? 'Un prestataire'} a ${it.resubmitted ? 'renvoyé son relevé corrigé' : 'envoyé son relevé'} : il attend votre validation.`
        : `Une intervention vous a été attribuée${by ? ' par ' + by : ''}.`
      const introHtml = report
        ? `<b>${esc(by ?? 'Un prestataire')}</b> a ${it.resubmitted ? 'renvoyé son relevé corrigé' : 'envoyé son relevé'} : il attend votre validation.`
        : `Une intervention vous a été attribuée${by ? ' par <b>' + esc(by) + '</b>' : ''}.`
      const fields: [string, string][] = [['Type', TYPE[it.type] ?? it.type], ['Lieu', place]]
      if (report) fields.push(['Bilan', OVERALL[it.overall ?? ''] ?? '—'])
      else fields.push(['Date prévue', date(it.planned_start)])
      fields.push(['Priorité', PRIORITY[it.priority] ?? it.priority])
      const button = report ? 'Voir et valider le relevé' : 'Ouvrir l’intervention'
      const alert = urgent || it.overall === 'danger'
      const text = [
        `Bonjour ${first},`, '', intro, '',
        `${it.number ?? ''} · ${it.title}`,
        ...fields.map(([k, v]) => `${k} : ${v}`), '',
        `${button} : ${link}`, '',
        'E-LIFE Côte d’Ivoire — message automatique, merci de ne pas y répondre.'
      ].join('\n')
      const row = (k: string, v: string) => `<tr><td style="padding:4px 12px 4px 0;color:#64748b">${k}</td><td style="padding:4px 0"><b>${esc(v)}</b></td></tr>`
      const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#0f172a;max-width:560px">
<p>Bonjour ${esc(first)},</p>
<p>${introHtml}</p>
<div style="border:1px solid #e2e8f0;border-left:4px solid ${alert ? '#dc2626' : '#E86C35'};border-radius:8px;padding:14px 16px;margin:16px 0">
<div style="font-size:12px;color:#64748b">${esc(it.number)}</div>
<div style="font-size:17px;font-weight:bold;margin:2px 0 10px">${esc(it.title)}</div>
<table style="border-collapse:collapse;font-size:14px">${fields.map(([k, v]) => row(k, v)).join('')}</table>
</div>
<p><a href="${link}" style="display:inline-block;background:#E86C35;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold">${button}</a></p>
<p style="font-size:12px;color:#94a3b8;margin-top:24px">E-LIFE Côte d’Ivoire — message automatique, merci de ne pas y répondre.</p>
</div>`
      await transport.sendMail({ from: `"E-LIFE Côte d’Ivoire" <${user}>`, to: it.email, subject, text, html })
      await db.from('notification_outbox').update({ sent_at: new Date().toISOString(), last_error: null }).eq('id', n.id)
      sent++
    } catch (e) {
      await db.from('notification_outbox').update({ last_error: String((e as Error).message ?? e).slice(0, 300) }).eq('id', n.id)
    }
  }
  return new Response(JSON.stringify({ sent, pending: (batch?.length ?? 0) - sent }), { headers: { 'Content-Type': 'application/json' } })
})
