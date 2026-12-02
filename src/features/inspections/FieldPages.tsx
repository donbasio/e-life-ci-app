import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronRight, ClipboardList, HardHat, MapPin, Navigation, Pause, Phone, Play, User } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { formatDate, formatFCFA } from '@/lib/format'
import { sb, unwrap } from '@/lib/supabase'
import { nameOf, useClients, useInvalidate, useSites } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useIntervention, useInterventions, useMaterials } from '@/lib/interventions'
import { CONTACT_ROLE_LABELS, INTERVENTION_STATUS, INTERVENTION_TYPE_LABELS, MATERIAL_STATUS, PRIORITY_META } from '@/lib/labels'
import type { Contact, Intervention, InterventionStatus } from '@/lib/types'
import { cn } from '@/lib/utils'
import { EmptyState, PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/StatusBadge'
import { NotesPanel } from '../interventions/InterventionPages'
import { InspectionPanel } from './InspectionPanel'
import { useInspectionReport } from '@/lib/inspections'
import { FieldBanners } from './Banners'

const OPEN: InterventionStatus[] = ['a_planifier', 'planifie', 'en_cours', 'en_attente']
const when = (i: Intervention) => i.planned_start ? formatDate(i.planned_start, 'EEEE d MMMM') : 'Date à confirmer'

/** Espace de l'électricien : ses interventions uniquement */
export function MyInterventionsPage() {
  const { profile } = useAuth()
  const { data: list } = useInterventions()
  const { data: sites } = useSites()
  const { data: clients } = useClients()
  const open = (list ?? []).filter((i) => OPEN.includes(i.status))
    .sort((a, b) => (a.status === 'en_cours' ? -1 : 0) - (b.status === 'en_cours' ? -1 : 0) || (a.planned_start ?? '9999').localeCompare(b.planned_start ?? '9999'))
  const done = (list ?? []).filter((i) => i.status === 'termine').slice(0, 15)
  const card = (i: Intervention) => {
    const site = sites?.find((s) => s.id === i.site_id)
    return (
      <Link key={i.id} to={`/mes-interventions/${i.id}`} className={cn('flex items-center gap-3 rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40', i.status === 'en_cours' && 'border-amber-300 bg-amber-50/40', i.priority === 'urgente' && 'border-red-300')}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{i.title}</span>
            {i.priority !== 'normale' && i.priority !== 'basse' && <StatusBadge map={PRIORITY_META} value={i.priority} />}
          </div>
          <div className="mt-1 flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="size-3.5 shrink-0" />{site?.name} · {nameOf(clients, site?.client_id)}{site?.address && ` · ${site.address}`}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <StatusBadge map={INTERVENTION_STATUS} value={i.status} />
            <span className="text-muted-foreground">{INTERVENTION_TYPE_LABELS[i.type]}</span>
            <span className="flex items-center gap-1 text-muted-foreground"><CalendarDays className="size-3.5" />{when(i)}</span>
          </div>
        </div>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    )
  }
  return (
    <>
      <PageHeader title={`Bonjour ${profile?.full_name?.split(' ')[0] ?? ''}`} description="Vos interventions attribuées. Ouvrez-en une pour voir l’adresse, les contacts et saisir votre relevé." />
      <FieldBanners />
      <div className="space-y-6">
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">À faire ({open.length})</h2>
          {open.length ? <div className="space-y-3">{open.map(card)}</div>
            : <Card><CardContent className="p-6"><EmptyState icon={HardHat} title="Aucune intervention en attente">Le bureau vous attribuera vos prochaines inspections ici.</EmptyState></CardContent></Card>}
        </section>
        {!!done.length && (
          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Terminées récemment</h2>
            <div className="space-y-3 opacity-80">{done.map(card)}</div>
          </section>
        )}
      </div>
    </>
  )
}

export function MyInterventionPage() {
  const { id = '' } = useParams()
  const invalidate = useInvalidate()
  const { data: i } = useIntervention(id)
  const { data: sites } = useSites()
  const { data: clients } = useClients()
  const { data: mats } = useMaterials(id)
  const { data: report } = useInspectionReport(id)
  const site = sites?.find((s) => s.id === i?.site_id)
  const { data: contacts } = useQuery({
    queryKey: ['contacts', site?.client_id], enabled: !!site,
    queryFn: async () => unwrap<Contact[]>(await sb.from('client_contacts').select('*').eq('client_id', site!.client_id))
  })
  if (!i) return null
  // inspection validée par le Co-Gérant : place aux travaux
  const worksPhase = !!report?.validated_at
  const awaiting = !!report?.submitted_at && !report?.validated_at
  const client = clients?.find((c) => c.id === site?.client_id)
  const address = [site?.address, site?.city].filter(Boolean).join(', ')

  async function setStatus(status: InterventionStatus) {
    try {
      unwrap(await sb.from('interventions').update({ status }).eq('id', id))
      await invalidate('interventions', 'intervention', 'notes')
      toast.success(status === 'en_cours' ? 'Intervention démarrée' : status === 'termine' ? 'Travaux terminés. Merci !' : 'Statut mis à jour')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <>
      <Link to="/mes-interventions" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Mes interventions</Link>
      <PageHeader
        title={i.title}
        description={<span className="inline-flex flex-wrap items-center gap-2"><span className="font-mono text-xs">{i.number}</span> · {INTERVENTION_TYPE_LABELS[i.type]} · <StatusBadge map={INTERVENTION_STATUS} value={i.status} /></span>}
        actions={awaiting ? <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-sm font-medium text-sky-900">En attente de validation par le Co-Gérant</span>
          : i.status !== 'termine' && i.status !== 'annule' && <>
          {i.status !== 'en_cours' && <Button variant="brand" onClick={() => void setStatus('en_cours')}><Play /> {worksPhase ? 'Je commence les travaux' : 'Je suis sur place'}</Button>}
          {i.status === 'en_cours' && <Button variant="outline" onClick={() => void setStatus('en_attente')}><Pause /> Mettre en attente</Button>}
          {worksPhase && i.status === 'en_cours' && <Button className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => { if (confirm('Confirmer que les travaux sont terminés ?')) void setStatus('termine') }}><CheckCircle2 /> Travaux terminés</Button>}
        </>}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="order-2 space-y-6 lg:order-1">
          <InspectionPanel intervention={i} mode="terrain" />
          <NotesPanel interventionId={i.id} />
        </div>
        <div className="order-1 space-y-4 lg:order-2">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><MapPin className="size-4 text-brand" /> Site</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div><div className="font-semibold">{site?.name}</div><div className="text-muted-foreground">{client?.name}</div></div>
              {address && <div>{address}</div>}
              {address && <Button asChild variant="outline" size="sm"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer"><Navigation /> Itinéraire</a></Button>}
              <div className="text-muted-foreground"><CalendarDays className="mr-1 inline size-4" />{when(i)}</div>
              {i.contractor_cost != null && <div className="rounded-lg border bg-muted/40 p-2">Montant convenu pour l’intervention : <b>{formatFCFA(i.contractor_cost)}</b></div>}
              {i.access_notes && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900"><b>Accès :</b> <span className="whitespace-pre-wrap">{i.access_notes}</span></div>}
            </CardContent>
          </Card>
          {(client?.phone || !!contacts?.length) && (
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Phone className="size-4 text-brand" /> Contacts</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {client?.phone && <a className="flex items-center justify-between rounded-lg border p-2 hover:bg-muted" href={`tel:${client.phone.replace(/\s/g, '')}`}><span><User className="mr-1 inline size-4" />{client.name}</span><span className="font-medium text-primary">{client.phone}</span></a>}
                {contacts?.filter((c) => c.phone).map((c) => (
                  <a key={c.id} className="flex items-center justify-between rounded-lg border p-2 hover:bg-muted" href={`tel:${c.phone!.replace(/\s/g, '')}`}>
                    <span>{c.name} <span className="text-xs text-muted-foreground">({CONTACT_ROLE_LABELS[c.role]})</span></span><span className="font-medium text-primary">{c.phone}</span>
                  </a>
                ))}
              </CardContent>
            </Card>
          )}
          {i.description && (
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ClipboardList className="size-4 text-brand" /> Consignes du bureau</CardTitle></CardHeader>
              <CardContent><p className="whitespace-pre-wrap text-sm">{i.description}</p></CardContent>
            </Card>
          )}
          {!!mats?.length && (
            <Card>
              <CardHeader><CardTitle className="text-base">Matériel prévu</CardTitle></CardHeader>
              <CardContent className="space-y-1.5 text-sm">
                {mats.map((m) => <div key={m.id} className="flex items-center justify-between gap-2"><span>{m.label} × {Number(m.quantity).toLocaleString('fr-FR')}</span><StatusBadge map={MATERIAL_STATUS} value={m.status} /></div>)}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}
