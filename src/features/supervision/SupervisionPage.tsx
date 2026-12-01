import * as React from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Activity, AlertTriangle, BellRing, CheckCheck, CircleDot, Hourglass, Radio, WifiOff } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import { rpc } from '@/lib/supabase'
import { nameOf, useClients, useInvalidate, useSites } from '@/lib/api'
import { ago, LIVE_META, systemName, useLiveStatuses, useMonitors, useSiteEvents, worstState } from '@/lib/supervision'
import type { LiveState, SiteEvent } from '@/lib/types'
import { cn } from '@/lib/utils'
import { EmptyState, PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { FilterBar, StatCard } from '@/components/ui-kit'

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

  // Un système supervisé = une ligne de statut ; les cartes regroupent les systèmes d'un même site
  const systems = (statuses ?? [])
    .map((st) => ({ st, mon: monitors?.find((m) => m.id === st.monitor_id) }))
    .filter((x): x is { st: typeof x.st; mon: NonNullable<typeof x.mon> } => !!x.mon)
  const active = systems.filter((x) => x.mon.enabled)
  const count = (s: LiveState) => active.filter((x) => x.st.state === s).length
  const bySite = (sites ?? []).map((site) => {
    const sys = systems.filter((x) => x.st.site_id === site.id)
    return { site, sys, state: worstState(sys.filter((x) => x.mon.enabled).map((x) => x.st.state)) }
  }).filter((x) => x.sys.length)
    .sort((a, b) => order(a.state) - order(b.state) || a.site.name.localeCompare(b.site.name))
  const list = bySite.filter((x) => filter === 'tous' || x.sys.some((y) => y.st.state === filter))
  const notMonitored = (sites?.length ?? 0) - bySite.length

  return (
    <>
      <PageHeader
        title="Supervision en direct"
        description="Installations clientes en ligne ou hors ligne, en temps réel. Seul le signal de vie est reçu : aucune donnée de la maison du client."
        actions={<span className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground"><Radio className="size-3.5 animate-pulse text-[#69BE28]" /> Temps réel</span>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Systèmes en ligne" value={count('en_ligne')} icon={Activity} tone="success" hint="Home Assistant, Miniservers Loxone…" />
        <StatCard label="Systèmes hors ligne" value={count('hors_ligne')} icon={WifiOff} tone="warning" hint="Aucun signal récent" />
        <StatCard label="En attente du 1er signal" value={count('inconnu')} icon={Hourglass} tone="brand" hint="Système à raccorder" />
        <StatCard label="Sites non supervisés" value={Math.max(0, notMonitored)} icon={CircleDot} tone="teal" hint="À activer depuis la fiche du site" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="space-y-4">
          <FilterBar<Filter> value={filter} onChange={setFilter} options={[['tous', 'Tous'], ['hors_ligne', 'Hors ligne'], ['en_ligne', 'En ligne'], ['inconnu', 'En attente']]} />
          {!bySite.length ? (
            <Card><CardContent className="p-6">
              <EmptyState icon={Radio} title="Aucun site supervisé">Ouvrez la fiche d’un site, onglet « Supervision », puis « Activer la supervision » pour obtenir sa clé et les instructions Loxone / Home Assistant.</EmptyState>
            </CardContent></Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {list.map(({ site, sys, state }) => {
                const m = LIVE_META[state]
                return (
                  <Link key={site.id} to={`/sites/${site.id}?onglet=supervision`}
                    className={cn('group rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40 hover:shadow-sm', state === 'hors_ligne' && 'ring-2', m.ring)}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-semibold group-hover:text-primary">{site.name}</div>
                        <div className="truncate text-xs text-muted-foreground">{nameOf(clients, site.client_id)}</div>
                      </div>
                    </div>
                    <ul className="mt-3 divide-y rounded-lg border">
                      {sys.map(({ st, mon }) => {
                        const sm = LIVE_META[st.state]
                        return (
                          <li key={mon.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                            <LiveDot state={mon.enabled ? st.state : 'inconnu'} />
                            <span className="min-w-0 flex-1 font-medium">{systemName(mon)}</span>
                            {mon.enabled
                              ? <span className={cn('shrink-0 text-xs', sm.text)}>{sm.label}{st.last_seen_at && <span className="text-muted-foreground"> · {ago(st.last_seen_at)}</span>}</span>
                              : <Badge variant="secondary">Désactivée</Badge>}
                          </li>
                        )
                      })}
                    </ul>
                  </Link>
                )
              })}
            </div>
          )}
        </div>

        <Card className="h-fit overflow-hidden xl:sticky xl:top-20">
          <CardHeader className="border-b"><CardTitle className="flex items-center gap-2 text-base"><BellRing className="size-4 text-brand" /> Connexions et coupures</CardTitle></CardHeader>
          <div className="max-h-[70vh] overflow-y-auto"><EventList events={events} siteName={siteName} /></div>
        </Card>
      </div>
    </>
  )
}

const order = (s: LiveState) => ({ alerte: 0, hors_ligne: 1, inconnu: 2, en_ligne: 3 })[s]
