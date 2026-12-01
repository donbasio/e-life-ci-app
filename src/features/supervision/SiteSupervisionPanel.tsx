import * as React from 'react'
import { toast } from 'sonner'
import { Check, Copy, ExternalLink, KeyRound, Loader2, Power, Radio, RefreshCw, Trash2 } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import { rpc, sb, unwrap } from '@/lib/supabase'
import { useInvalidate } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { ago, LIVE_META, useLiveStatuses, useMonitors, useSiteEvents } from '@/lib/supervision'
import { cn } from '@/lib/utils'
import { EmptyState } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { NativeSelect } from '@/components/ui/native-select'
import { Field } from '@/components/ui/field'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { InfoRow } from '@/components/ui-kit'
import { DataChips, EventList, LiveDot, useTick } from './SupervisionPage'
import { setupTexts } from './instructions'

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
  toast.success('Copié')
}

function CodeBlock({ title, text }: { title?: string; text: string }) {
  const [done, setDone] = React.useState(false)
  return (
    <div className="overflow-hidden rounded-lg border bg-[#061318] text-[#cfdde1]">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-xs text-[#8fa8b0]">
        <span>{title}</span>
        <button type="button" className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-white/10 hover:text-white"
          onClick={() => { void copy(text); setDone(true); setTimeout(() => setDone(false), 1500) }}>
          {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copier
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed">{text}</pre>
    </div>
  )
}

/** Instructions d'installation (avec la clé si elle vient d'être générée, sinon « VOTRE_CLÉ ») */
function SetupGuide({ token }: { token: string | null }) {
  const t = setupTexts(token ?? 'VOTRE_CLÉ')
  return (
    <Tabs defaultValue="ha">
      <TabsList>
        <TabsTrigger value="ha">Home Assistant</TabsTrigger>
        <TabsTrigger value="loxone">Loxone</TabsTrigger>
        <TabsTrigger value="test">Tester</TabsTrigger>
      </TabsList>
      <TabsContent value="ha" className="space-y-3 text-sm">
        <p className="text-muted-foreground">1. Ajoutez la clé dans <b>secrets.yaml</b>, 2. le service d’envoi dans <b>configuration.yaml</b>, 3. les automatisations, puis redémarrez Home Assistant. Le site apparaît « En ligne » au premier signal.</p>
        <CodeBlock title="secrets.yaml" text={t.haSecrets} />
        <CodeBlock title="configuration.yaml" text={t.haConfig} />
        <CodeBlock title="automations.yaml" text={t.haAutomations} />
        <p className="text-xs text-muted-foreground">Autres événements : même action avec <code>type: event</code>, <code>severity</code> (info, avertissement, critique), <code>kind</code> (power, water, fire…) et <code>title</code>. Valeurs mesurées : <code>data: {'{'}temperature: "{'{{'} states('sensor.salon_temperature') {'}}'}"{'}'}</code>.</p>
      </TabsContent>
      <TabsContent value="loxone" className="space-y-3 text-sm">
        <p className="text-muted-foreground">Miniserver Gen. 2 ou Go (HTTPS requis ; pour un Miniserver Gen. 1, passez par Home Assistant). Dans Loxone Config :</p>
        <ol className="list-decimal space-y-2 pl-5">
          <li><b>Périphériques virtuels → Sortie virtuelle</b>, adresse :</li>
        </ol>
        <CodeBlock title="Adresse de la sortie virtuelle" text={t.loxoneAddress} />
        <ol start={2} className="list-decimal space-y-2 pl-5">
          <li>Ajoutez une <b>commande de sortie virtuelle</b> « E-LIFE signal de vie », méthode <b>GET</b>, commande pour <b>ON</b> ci-dessous, et reliez-la à un <b>générateur d’impulsions</b> (toutes les 5 minutes).</li>
        </ol>
        <CodeBlock title="Commande pour ON — signal de vie" text={t.loxoneHeartbeat} />
        <ol start={3} className="list-decimal space-y-2 pl-5">
          <li>Commande « E-LIFE alarme », reliée à la sortie d’alarme du bloc <b>Alarme</b> :</li>
        </ol>
        <CodeBlock title="Commande pour ON — alarme" text={t.loxoneAlarm} />
        <p className="text-xs text-muted-foreground">Option : envoyer une valeur (température, consommation…) avec <code>{'<v>'}</code> : <code className="break-all">{t.loxoneValue}</code></p>
      </TabsContent>
      <TabsContent value="test" className="space-y-3 text-sm">
        <p className="text-muted-foreground">Ouvrez ce lien dans un navigateur : la réponse <code>{'{"ok":true}'}</code> s’affiche et le site passe « En ligne » ici, instantanément.</p>
        <CodeBlock title="Lien de test (signal de vie)" text={t.testUrl} />
        {token && <Button variant="outline" size="sm" asChild><a href={t.testUrl} target="_blank" rel="noreferrer"><ExternalLink /> Envoyer un signal de test</a></Button>}
      </TabsContent>
    </Tabs>
  )
}

export function SiteSupervisionPanel({ siteId, siteName }: { siteId: string; siteName: string }) {
  useTick()
  const { can } = useAuth()
  const invalidate = useInvalidate()
  const { data: monitors } = useMonitors()
  const { data: statuses } = useLiveStatuses()
  const { data: events } = useSiteEvents(siteId, 50)
  const mon = monitors?.find((m) => m.site_id === siteId)
  const st = statuses?.find((s) => s.site_id === siteId)
  const [token, setToken] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)

  async function issue(renew: boolean) {
    if (renew && !confirm('Générer une nouvelle clé ? L’ancienne cessera immédiatement de fonctionner : il faudra la remplacer dans Loxone / Home Assistant.')) return
    setPending(true)
    try {
      setToken(await rpc<string>('monitor_issue_token', { p_site: siteId }))
      await invalidate('monitors', 'live-status')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setPending(false)
    }
  }
  async function update(patch: Partial<{ enabled: boolean; offline_after_minutes: number }>) {
    try {
      unwrap(await sb.from('site_monitors').update(patch).eq('site_id', siteId))
      await invalidate('monitors')
      toast.success('Réglage enregistré')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  async function remove() {
    if (!confirm(`Retirer la supervision de « ${siteName} » ? La clé sera supprimée et l’historique des événements effacé.`)) return
    try {
      unwrap(await sb.from('site_monitors').delete().eq('site_id', siteId))
      await invalidate('monitors', 'live-status', 'site-events')
      toast.success('Supervision retirée')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const tokenDialog = (
    <Dialog open={!!token} onOpenChange={(o) => !o && setToken(null)}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="size-5 text-brand" /> Clé de supervision — {siteName}</DialogTitle>
          <DialogDescription>Copiez-la maintenant : pour votre sécurité, elle ne sera plus jamais affichée (seule son empreinte est conservée). Rangez-la dans le coffre-fort du site.</DialogDescription>
        </DialogHeader>
        {token && <CodeBlock title="Clé du site" text={token} />}
        <SetupGuide token={token} />
        <DialogFooter><Button onClick={() => setToken(null)}>J’ai copié la clé</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )

  if (!mon) {
    return (
      <>
        <Card>
          <CardContent className="p-6">
            <EmptyState icon={Radio} title="Supervision non activée">
              Activez la supervision pour suivre ce site en temps réel : en ligne / hors ligne, alarmes et valeurs envoyées par Loxone ou Home Assistant.
              <div className="mt-4"><Button variant="brand" disabled={pending} onClick={() => void issue(false)}>{pending ? <Loader2 className="animate-spin" /> : <Radio />} Activer la supervision</Button></div>
            </EmptyState>
          </CardContent>
        </Card>
        {tokenDialog}
      </>
    )
  }

  const state = st?.state ?? 'inconnu'
  const m = LIVE_META[state]
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <Card className={cn((state === 'alerte' || state === 'hors_ligne') && 'ring-2', m.ring)}>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2 text-base"><LiveDot state={state} /> <span className={m.text}>{m.label}</span></CardTitle>
            {!mon.enabled && <Badge variant="secondary">Supervision désactivée</Badge>}
          </CardHeader>
          <CardContent className="space-y-1">
            <InfoRow label="Dernier signal"><span title={st?.last_seen_at ? formatDateTime(st.last_seen_at) : undefined}>{ago(st?.last_seen_at)}</span></InfoRow>
            <InfoRow label="Dans cet état depuis">{st ? formatDateTime(st.state_since) : '—'}</InfoRow>
            <InfoRow label="Alarmes non acquittées">{st?.open_alerts ?? 0}</InfoRow>
            <InfoRow label="Clé">…{mon.token_hint} <span className="text-xs text-muted-foreground">(générée le {formatDateTime(mon.token_rotated_at ?? mon.created_at)})</span></InfoRow>
            {st && Object.keys(st.data ?? {}).length > 0 && <div className="pt-3"><DataChips data={st.data} max={12} /></div>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Installation sur le site</CardTitle></CardHeader>
          <CardContent><SetupGuide token={null} /></CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Réglages</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Field label="Passer « hors ligne » après">
              <NativeSelect value={String(mon.offline_after_minutes)} onChange={(e) => void update({ offline_after_minutes: Number(e.target.value) })}>
                {[10, 15, 30, 60, 180].map((n) => <option key={n} value={n}>{n < 60 ? `${n} minutes sans signal` : `${n / 60} h sans signal`}</option>)}
              </NativeSelect>
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => void update({ enabled: !mon.enabled })}><Power /> {mon.enabled ? 'Désactiver' : 'Réactiver'}</Button>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => void issue(true)}><RefreshCw /> Nouvelle clé</Button>
              {can('delete') && <Button variant="outline" size="sm" className="text-destructive" onClick={() => void remove()}><Trash2 /> Retirer</Button>}
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader className="border-b"><CardTitle className="text-base">Historique</CardTitle></CardHeader>
          <div className="max-h-[60vh] overflow-y-auto"><EventList events={events} showSite={false} /></div>
        </Card>
      </div>
      {tokenDialog}
    </div>
  )
}
