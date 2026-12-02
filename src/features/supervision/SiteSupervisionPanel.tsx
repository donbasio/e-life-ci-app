import * as React from 'react'
import { toast } from 'sonner'
import { Check, Copy, ExternalLink, KeyRound, Plus, Power, Radio, RefreshCw, Trash2 } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import { rpc, sb, unwrap } from '@/lib/supabase'
import { useInvalidate } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { ago, LIVE_META, sinceValue, STATE_SINCE_LABEL, SYSTEM_LABELS, systemName, useLiveStatuses, useMonitors, useSiteEvents } from '@/lib/supervision'
import type { MonitorSystem } from '@/lib/types'
import { cn } from '@/lib/utils'
import { EmptyState } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { NativeSelect } from '@/components/ui/native-select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { InfoRow } from '@/components/ui-kit'
import { EventList, LiveDot, useTick } from './SupervisionPage'
import { setupTexts } from './instructions'
import { HomeAssistantRemote } from './RemoteAccess'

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
function SetupGuide({ token, system }: { token: string | null; system: MonitorSystem }) {
  const t = setupTexts(token ?? 'VOTRE_CLÉ')
  return (
    <Tabs key={system} defaultValue={system === 'home_assistant' ? 'ha' : system === 'loxone' ? 'loxone' : 'test'}>
      <TabsList>
        <TabsTrigger value="ha">Home Assistant</TabsTrigger>
        <TabsTrigger value="loxone">Loxone</TabsTrigger>
        <TabsTrigger value="test">Tester</TabsTrigger>
      </TabsList>
      <TabsContent value="ha" className="space-y-3 text-sm">
        <p className="text-muted-foreground">1. Ajoutez la clé dans <b>secrets.yaml</b>, 2. le service d’envoi dans <b>configuration.yaml</b>, 3. l’automatisation, puis <b>redémarrez</b> Home Assistant. Le site apparaît « En ligne » au premier signal.</p>
        <CodeBlock title="secrets.yaml" text={t.haSecrets} />
        <CodeBlock title="configuration.yaml" text={t.haConfig} />
        <CodeBlock title="automations.yaml" text={t.haAutomations} />
        <p className="text-xs text-muted-foreground">Confidentialité : Home Assistant envoie uniquement « je suis en ligne ». Aucune donnée de la maison (températures, caméras, alarmes…) n’est transmise à E-LIFE.</p>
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
        <p className="text-xs text-muted-foreground">Confidentialité : le Miniserver envoie uniquement « je suis en ligne ». Aucune donnée de la maison n’est transmise à E-LIFE.</p>
      </TabsContent>
      <TabsContent value="test" className="space-y-3 text-sm">
        <p className="text-muted-foreground">Ouvrez ce lien dans un navigateur : la réponse <code>{'{"ok":true}'}</code> s’affiche et le système passe « En ligne » ici, instantanément. Pour un autre équipement (routeur, NVR, passerelle…), programmez-le pour appeler ce lien toutes les 5 minutes.</p>
        <CodeBlock title="Lien de test (signal de vie)" text={t.testUrl} />
        {token && <Button variant="outline" size="sm" asChild><a href={t.testUrl} target="_blank" rel="noreferrer"><ExternalLink /> Envoyer un signal de test</a></Button>}
      </TabsContent>
    </Tabs>
  )
}

const SYSTEMS: MonitorSystem[] = ['home_assistant', 'loxone', 'tuya', 'autre']

export function SiteSupervisionPanel({ siteId, siteName }: { siteId: string; siteName: string }) {
  useTick()
  const { can } = useAuth()
  const invalidate = useInvalidate()
  const { data: monitors } = useMonitors()
  const { data: statuses } = useLiveStatuses()
  const { data: events } = useSiteEvents(siteId, 50)
  const mons = (monitors ?? []).filter((m) => m.site_id === siteId)
  const [issued, setIssued] = React.useState<{ token: string; system: MonitorSystem; name: string } | null>(null)
  const [adding, setAdding] = React.useState(false)
  const [pending, setPending] = React.useState(false)
  const free = SYSTEMS.filter((x) => !mons.some((m) => m.system === x))

  async function issue(system: MonitorSystem, renew: boolean, name: string) {
    if (renew && !confirm(`Générer une nouvelle clé pour « ${name} » ? L’ancienne cessera immédiatement de fonctionner : il faudra la remplacer sur l’installation.`)) return
    setPending(true)
    try {
      const token = await rpc<string>('monitor_issue_token', { p_site: siteId, p_system: system })
      setIssued({ token, system, name })
      setAdding(false)
      await invalidate('monitors', 'live-status', 'site-events')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setPending(false)
    }
  }
  async function update(id: string, patch: Partial<{ enabled: boolean; offline_after_minutes: number }>) {
    try {
      unwrap(await sb.from('site_monitors').update(patch).eq('id', id))
      await invalidate('monitors')
      toast.success('Réglage enregistré')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  async function remove(id: string, name: string) {
    if (!confirm(`Retirer la supervision de « ${name} » sur ce site ? Sa clé et son historique seront supprimés.`)) return
    try {
      unwrap(await sb.from('site_monitors').delete().eq('id', id))
      await invalidate('monitors', 'live-status', 'site-events')
      toast.success('Supervision retirée')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const dialogs = (
    <>
      <Dialog open={!!issued} onOpenChange={(o) => !o && setIssued(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><KeyRound className="size-5 text-brand" /> Clé « {issued?.name} » — {siteName}</DialogTitle>
            <DialogDescription>Copiez-la maintenant : pour votre sécurité, elle ne sera plus jamais affichée (seule son empreinte est conservée). Rangez-la dans le coffre-fort du site. Chaque système a sa propre clé.</DialogDescription>
          </DialogHeader>
          {issued && <CodeBlock title={`Clé — ${issued.name}`} text={issued.token} />}
          {issued && <SetupGuide token={issued.token} system={issued.system} />}
          <DialogFooter><Button onClick={() => setIssued(null)}>J’ai copié la clé</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Superviser un Système</DialogTitle>
            <DialogDescription>Choisissez l’équipement de ce site à surveiller. Chacun aura son propre voyant en ligne / hors ligne.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {free.map((x) => (
              <Button key={x} variant="outline" className="h-auto justify-start py-3" disabled={pending} onClick={() => void issue(x, false, SYSTEM_LABELS[x])}>
                <Radio className="text-brand" /> {SYSTEM_LABELS[x]}
              </Button>
            ))}
            {!free.length && <p className="text-sm text-muted-foreground">Tous les types de systèmes sont déjà supervisés sur ce site.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )

  if (!mons.length) {
    return (
      <>
        <Card>
          <CardContent className="p-6">
            <EmptyState icon={Radio} title="Supervision non activée">
              Supervisez séparément chaque système du site (Home Assistant, Miniserver Loxone…) pour savoir en temps réel s’il est en ligne ou hors ligne. Aucune donnée de la maison du client n’est collectée.
              <div className="mt-4"><Button variant="brand" onClick={() => setAdding(true)}><Plus /> Superviser un système</Button></div>
            </EmptyState>
          </CardContent>
        </Card>
        {dialogs}
      </>
    )
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        {mons.map((mon) => {
          const st = statuses?.find((x) => x.monitor_id === mon.id)
          const state = mon.enabled ? st?.state ?? 'inconnu' : 'inconnu'
          const m = LIVE_META[state]
          const name = systemName(mon)
          return (
            <Card key={mon.id} className={cn(state === 'hors_ligne' && 'ring-2', m.ring)}>
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                <CardTitle className="flex items-center gap-2 text-base"><LiveDot state={state} /> {name}</CardTitle>
                {mon.enabled ? <span className={cn('text-sm font-medium', m.text)}>{m.label}</span> : <Badge variant="secondary">Supervision désactivée</Badge>}
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1">
                  <InfoRow label="Dernier signal"><span title={st?.last_seen_at ? formatDateTime(st.last_seen_at) : undefined}>{ago(st?.last_seen_at)}</span></InfoRow>
                  <InfoRow label={STATE_SINCE_LABEL[state]}><span title={st ? formatDateTime(st.state_since) : undefined}>{st ? sinceValue(st.state_since) : '—'}</span></InfoRow>
                  <InfoRow label="Clé">…{mon.token_hint} <span className="text-xs text-muted-foreground">(générée le {formatDateTime(mon.token_rotated_at ?? mon.created_at)})</span></InfoRow>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <NativeSelect className="w-auto" aria-label="Délai avant hors ligne" value={String(mon.offline_after_minutes)} onChange={(e) => void update(mon.id, { offline_after_minutes: Number(e.target.value) })}>
                    {[10, 15, 30, 60, 180].map((n) => <option key={n} value={n}>Hors ligne après {n < 60 ? `${n} min` : `${n / 60} h`}</option>)}
                  </NativeSelect>
                  <Button variant="outline" size="sm" onClick={() => void update(mon.id, { enabled: !mon.enabled })}><Power /> {mon.enabled ? 'Désactiver' : 'Réactiver'}</Button>
                  <Button variant="outline" size="sm" disabled={pending} onClick={() => void issue(mon.system, true, name)}><RefreshCw /> Nouvelle clé</Button>
                  {can('delete') && <Button variant="outline" size="sm" className="text-destructive" onClick={() => void remove(mon.id, name)}><Trash2 /> Retirer</Button>}
                </div>
                {mon.system === 'home_assistant' && <HomeAssistantRemote monitorId={mon.id} name={name} online={state === 'en_ligne'} />}
              </CardContent>
            </Card>
          )
        })}
        {!!free.length && <Button variant="outline" onClick={() => setAdding(true)}><Plus /> Superviser un autre système (Loxone, Home Assistant…)</Button>}

        <Card>
          <CardHeader><CardTitle className="text-base">Instructions d’Installation</CardTitle></CardHeader>
          <CardContent><SetupGuide token={null} system={mons[0].system} /></CardContent>
        </Card>
      </div>

      <Card className="h-fit overflow-hidden">
        <CardHeader className="border-b"><CardTitle className="text-base">Historique</CardTitle></CardHeader>
        <div className="max-h-[60vh] overflow-y-auto"><EventList events={events} showSite={false} /></div>
      </Card>
      {dialogs}
    </div>
  )
}
