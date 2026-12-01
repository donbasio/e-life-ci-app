import * as React from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Activity, AlertTriangle, BellRing, CheckCheck, CircleDot, Radio, WifiOff } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import { rpc } from '@/lib/supabase'
import { nameOf, useClients, useInvalidate, useSites } from '@/lib/api'
import { ago, LIVE_META, useLiveStatuses, useMonitors, useSiteEvents } from '@/lib/supervision'
import type { LiveState, SiteEvent } from '@/lib/types'
import { cn } from '@/lib/utils'
import { EmptyState, PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { FilterBar, SolutionsDots, StatCard } from '@/components/ui-kit'

/** Re-rendu périodique pour que « il y a 2 min » reste juste */
export function useTick(ms = 30_000) {
  const [, set] = React.useState(0)
  React.useEffect(() => { const t = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(t) }, [ms])
}

export function LiveDot({ state, className }: { state: LiveState; className?: string }) {
  const m = LIVE_META[state]
  const pulse = state === 'alerte' || state === 'hors_ligne'
  return (
    <span className={cn('relative inline-flex size-2.5 shrink-0', className)}>
      {pulse && <span className={cn('absolute inset-0 animate-ping rounded-full opacity-60', m.dot)} />}
      <span className={cn('relative inline-flex size-2.5 rounded-full', m.dot)} />
    </span>
  )
}

const DATA_LABELS: Record<string, string> = { temperature: 'Température', humidity: 'Humidité', power: 'Puissance', energy: 'Énergie', version: 'Version' }
const fmtValue = (k: string, v: unknown) => {
  if (typeof v === 'number') {
    if (k === 'temperature') return `${v.toLocaleString('fr-FR')} °C`
    if (k === 'humidity') return `${v.toLocaleString('fr-FR')} %`
    if (k === 'power') return `${v.toLocaleString('fr-FR')} W`
    return v.toLocaleString('fr-FR')
  }
  return String(v)
}
export function DataChips({ data, max = 4 }: { data: Record<string, unknown>; max?: number }) {
  const entries = Object.entries(data ?? {}).slice(0, max)
  if (!entries.length) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {entries.map(([k, v]) => (
        <span key={k} className="rounded-md border bg-muted/50 px-2 py-0.5 text-xs"><span className="text-muted-foreground">{DATA_LABELS[k] ?? k} </span><span className="font-medium tabular-nums">{fmtValue(k, v)}</span></span>
      ))}
    </div>
  )
}

const SEVERITY_ICON = { critique: AlertTriangle, avertissement: BellRing, info: CircleDot } as const
const SEVERITY_TONE = { critique: 'text-red-600 bg-red-50', avertissement: 'text-amber-600 bg-amber-50', info: 'text-[#2c93b0] bg-[#2c93b0]/10' } as const

export function EventList({ events, siteName, showSite = true }: { events: SiteEvent[] | undefined; siteName?: (id: string) => string; showSite?: boolean }) {
  const invalidate = useInvalidate()
  async function ack(e: SiteEvent) {
    try {
      await rpc('monitor_ack', { p_event: e.id })
      await invalidate('site-events', 'live-status')
      toast.success('Alarme acquittée')
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  if (!events?.length) return <p className="py-8 text-center text-sm text-muted-foreground">Aucun événement pour le moment.</p>
  return (
    <ul className="divide-y">
      {events.map((e) => {
        const Icon = SEVERITY_ICON[e.severity]
        const open = e.severity === 'critique' && !e.acknowledged_at
        return (
          <li key={e.id} className={cn('flex items-start gap-3 px-4 py-3', open && 'bg-red-50/60')}>
            <span className={cn('mt-0.5 grid size-7 shrink-0 place-items-center rounded-full', SEVERITY_TONE[e.severity])}><Icon className="size-3.5" /></span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{e.title}</div>
              <div className="text-xs text-muted-foreground">
                {showSite && siteName && <><Link className="hover:underline" to={`/sites/${e.site_id}?onglet=supervision`}>{siteName(e.site_id)}</Link> · </>}
                <span title={formatDateTime(e.occurred_at)}>{ago(e.occurred_at)}</span>
                {e.source === 'systeme' && ' · système'}
                {e.acknowledged_at && ` · acquittée ${ago(e.acknowledged_at)}`}
              </div>
            </div>
            {open && <Button size="sm" variant="outline" className="shrink-0" onClick={() => void ack(e)}><CheckCheck /> Acquitter</Button>}
          </li>
        )
      })}
    </ul>
  )
}

type Filter = LiveState | 'tous'

export function SupervisionPage() {
  useTick()
  const { data: sites } = useSites()
  const { data: clients } = useClients()
  const { data: statuses } = useLiveStatuses()
  const { data: monitors } = useMonitors()
  const { data: events } = useSiteEvents(undefined, 80)
  const [filter, setFilter] = React.useState<Filter>('tous')
  const siteName = (id: string) => nameOf(sites, id)

  const monitored = (statuses ?? [])
    .map((st) => ({ st, site: sites?.find((s) => s.id === st.site_id), mon: monitors?.find((m) => m.site_id === st.site_id) }))
    .filter((x) => x.site)
    .sort((a, b) => order(a.st.state) - order(b.st.state) || a.site!.name.localeCompare(b.site!.name))
  const count = (s: LiveState) => monitored.filter((x) => x.st.state === s && x.mon?.enabled !== false).length
  const list = monitored.filter((x) => filter === 'tous' || x.st.state === filter)
  const notMonitored = (sites?.length ?? 0) - monitored.length

  return (
    <>
      <PageHeader
        title="Supervision en direct"
        description="État des installations clientes, mis à jour en temps réel par les signaux envoyés par chaque site."
        actions={<span className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground"><Radio className="size-3.5 animate-pulse text-[#69BE28]" /> Temps réel</span>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="En ligne" value={count('en_ligne')} icon={Activity} tone="success" />
        <StatCard label="En alerte" value={count('alerte')} icon={AlertTriangle} tone="brand" hint="Alarme non acquittée" />
        <StatCard label="Hors ligne" value={count('hors_ligne')} icon={WifiOff} tone="warning" hint="Aucun signal récent" />
        <StatCard label="Sites non supervisés" value={Math.max(0, notMonitored)} icon={CircleDot} tone="teal" hint="À activer depuis la fiche du site" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="space-y-4">
          <FilterBar<Filter> value={filter} onChange={setFilter} options={[['tous', 'Tous'], ['alerte', 'En alerte'], ['hors_ligne', 'Hors ligne'], ['en_ligne', 'En ligne'], ['inconnu', 'En attente']]} />
          {!monitored.length ? (
            <Card><CardContent className="p-6">
              <EmptyState icon={Radio} title="Aucun site supervisé">Ouvrez la fiche d’un site, onglet « Supervision », puis « Activer la supervision » pour obtenir sa clé et les instructions Loxone / Home Assistant.</EmptyState>
            </CardContent></Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {list.map(({ st, site, mon }) => {
                const m = LIVE_META[st.state]
                return (
                  <Link key={st.site_id} to={`/sites/${st.site_id}?onglet=supervision`}
                    className={cn('group rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40 hover:shadow-sm', (st.state === 'alerte' || st.state === 'hors_ligne') && 'ring-2', m.ring)}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-semibold group-hover:text-primary">{site!.name}</div>
                        <div className="truncate text-xs text-muted-foreground">{nameOf(clients, site!.client_id)}</div>
                      </div>
                      <span className={cn('inline-flex shrink-0 items-center gap-1.5 text-xs font-medium', m.text)}><LiveDot state={st.state} /> {m.label}</span>
                    </div>
                    <SolutionsDots site={site!} className="mt-3 text-xs" />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>Dernier signal : <span className="font-medium text-foreground">{ago(st.last_seen_at)}</span></span>
                      {mon && !mon.enabled && <Badge variant="secondary">Désactivée</Badge>}
                      {st.open_alerts > 0 && <Badge variant="danger">{st.open_alerts} alarme{st.open_alerts > 1 ? 's' : ''}</Badge>}
                    </div>
                    {Object.keys(st.data ?? {}).length > 0 && <div className="mt-3"><DataChips data={st.data} /></div>}
                  </Link>
                )
              })}
            </div>
          )}
        </div>

        <Card className="h-fit overflow-hidden xl:sticky xl:top-20">
          <CardHeader className="border-b"><CardTitle className="flex items-center gap-2 text-base"><BellRing className="size-4 text-brand" /> Événements en direct</CardTitle></CardHeader>
          <div className="max-h-[70vh] overflow-y-auto"><EventList events={events} siteName={siteName} /></div>
        </Card>
      </div>
    </>
  )
}

const order = (s: LiveState) => ({ alerte: 0, hors_ligne: 1, inconnu: 2, en_ligne: 3 })[s]
