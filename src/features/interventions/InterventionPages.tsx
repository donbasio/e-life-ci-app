import * as React from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  ArrowLeft, CalendarDays, ClipboardList, HardHat, ListChecks, MapPin, MessageSquare, Package, Pencil, Plus, Search, Send, Trash2, Users
} from 'lucide-react'
import { formatDate, formatDateTime, formatFCFA } from '@/lib/format'
import { sb, unwrap } from '@/lib/supabase'
import { nameOf, useCatalog, useClients, useInvalidate, useProfiles, useSites } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useIntervention, useInterventions, useMaterials, useNotes } from '@/lib/interventions'
import {
  entries, INTERVENTION_STATUS, ROLE_LABELS, INTERVENTION_TYPE_LABELS, MATERIAL_STATUS, PRIORITY_META
} from '@/lib/labels'
import type { Intervention, InterventionPriority, InterventionStatus, InterventionType, MaterialStatus } from '@/lib/types'
import { cn } from '@/lib/utils'
import { EmptyState, PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { Checkbox } from '@/components/ui/checkbox'
import { StatusBadge } from '@/components/StatusBadge'
import { Avatar } from '@/components/Avatar'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { FilterBar, InfoRow } from '@/components/ui-kit'
import { InspectionPanel } from '../inspections/InspectionPanel'
import { PendingValidationBanner } from '../inspections/Banners'

const nul = (v: string) => (v.trim() ? v.trim() : null)
const ACTIVE: InterventionStatus[] = ['a_planifier', 'planifie', 'en_cours', 'en_attente']
const COLUMNS: InterventionStatus[] = ['a_planifier', 'planifie', 'en_cours', 'en_attente', 'termine']

function dateRange(i: Pick<Intervention, 'planned_start' | 'planned_end'>) {
  if (!i.planned_start) return 'Date à fixer'
  if (!i.planned_end || i.planned_end === i.planned_start) return formatDate(i.planned_start, 'EEE d MMM yyyy')
  return `${formatDate(i.planned_start, 'd MMM')} → ${formatDate(i.planned_end, 'd MMM yyyy')}`
}

function Team({ ids, size = 'size-7' }: { ids: string[]; size?: string }) {
  const { data: profiles } = useProfiles()
  const people = ids.map((id) => profiles?.find((p) => p.id === id)).filter(Boolean)
  if (!people.length) return <span className="text-xs text-muted-foreground">Équipe à désigner</span>
  return (
    <span className="flex -space-x-2">
      {people.map((p) => <span key={p!.id} title={p!.full_name} className="rounded-full ring-2 ring-card"><Avatar profile={p} className={cn(size, 'text-[10px]')} /></span>)}
    </span>
  )
}

// ============================================================================ Liste / tableau
type View = 'tableau' | 'liste' | 'materiel'

export function InterventionsPage() {
  const [params, setParams] = useSearchParams()
  const view = (params.get('vue') as View) ?? 'tableau'
  const { data: list } = useInterventions()
  const { data: sites } = useSites()
  const { data: clients } = useClients()
  const [type, setType] = React.useState<InterventionType | 'tous'>('tous')
  const [search, setSearch] = React.useState('')
  const [creating, setCreating] = React.useState(false)
  const navigate = useNavigate()
  const s = search.trim().toLowerCase()
  const siteOf = (id: string) => sites?.find((x) => x.id === id)
  const filtered = (list ?? []).filter((i) => (type === 'tous' || i.type === type) && (!s || [i.title, i.number, siteOf(i.site_id)?.name, nameOf(clients, siteOf(i.site_id)?.client_id)].some((v) => v?.toLowerCase().includes(s))))
  const recentDone = (i: Intervention) => i.status !== 'termine' || (i.completed_at && Date.now() - new Date(i.completed_at).getTime() < 30 * 86400000)

  return (
    <>
      <PageHeader
        title="Chantiers & Interventions"
        description="Chantiers en cours et à venir, demandes de modification des clients, matériel à préparer et notes partagées avec toute l’équipe."
        actions={<Button onClick={() => setCreating(true)}><Plus /> Nouvelle intervention</Button>}
      />
      <PendingValidationBanner />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <FilterBar<View> value={view} onChange={(v) => setParams({ vue: v }, { replace: true })} options={[['tableau', 'Tableau'], ['liste', 'Liste'], ['materiel', 'Matériel à préparer']]} />
        {view !== 'materiel' && <>
          <NativeSelect className="w-auto" value={type} onChange={(e) => setType(e.target.value as InterventionType | 'tous')}>
            <option value="tous">Tous les types</option>
            {entries(INTERVENTION_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </NativeSelect>
          <div className="relative w-full max-w-xs">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Chantier, site, client, n°…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </>}
      </div>

      {view === 'tableau' && (
        !list?.length ? <Card><CardContent className="p-6"><EmptyState icon={HardHat} title="Aucune intervention">Créez la première : nouvelle installation, demande de modification d’un client, maintenance…</EmptyState></CardContent></Card> : (
          <div className="grid gap-4 overflow-x-auto pb-2 lg:grid-cols-5">
            {COLUMNS.map((st) => {
              const col = filtered.filter((i) => i.status === st && recentDone(i))
              return (
                <div key={st} className="min-w-0 rounded-xl bg-muted/50 p-2">
                  <div className="flex items-center justify-between px-2 py-1.5">
                    <StatusBadge map={INTERVENTION_STATUS} value={st} />
                    <span className="text-xs text-muted-foreground">{col.length}{st === 'termine' && ' · 30 j'}</span>
                  </div>
                  <div className="space-y-2">
                    {col.map((i) => <InterventionCard key={i.id} i={i} site={siteOf(i.site_id)?.name} client={nameOf(clients, siteOf(i.site_id)?.client_id)} />)}
                    {!col.length && <p className="px-2 py-4 text-center text-xs text-muted-foreground">—</p>}
                  </div>
                </div>
              )
            })}
          </div>
        )
      )}

      {view === 'liste' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Intervention</TableHead><TableHead>Site · client</TableHead><TableHead>Type</TableHead><TableHead>Prévu</TableHead><TableHead>Équipe</TableHead><TableHead>Statut</TableHead></TableRow></TableHeader>
              <TableBody>
                {filtered.map((i) => (
                  <TableRow key={i.id} className="cursor-pointer" onClick={() => navigate(`/interventions/${i.id}`)}>
                    <TableCell><div className="font-medium">{i.title}</div><div className="text-xs text-muted-foreground">{i.number}{i.priority !== 'normale' && <> · <span className={i.priority === 'urgente' ? 'text-red-600' : ''}>{PRIORITY_META[i.priority].label}</span></>}</div></TableCell>
                    <TableCell>{siteOf(i.site_id)?.name}<div className="text-xs text-muted-foreground">{nameOf(clients, siteOf(i.site_id)?.client_id)}</div></TableCell>
                    <TableCell className="text-sm">{INTERVENTION_TYPE_LABELS[i.type]}</TableCell>
                    <TableCell className="text-sm">{dateRange(i)}</TableCell>
                    <TableCell><Team ids={i.assignees} /></TableCell>
                    <TableCell><StatusBadge map={INTERVENTION_STATUS} value={i.status} /></TableCell>
                  </TableRow>
                ))}
                {!filtered.length && <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Aucune intervention.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {view === 'materiel' && <MaterialsToPrepare />}

      <InterventionDialog open={creating} intervention={null} onClose={(id) => { setCreating(false); if (id) navigate(`/interventions/${id}`) }} />
    </>
  )
}

function InterventionCard({ i, site, client }: { i: Intervention; site?: string; client?: string }) {
  const { data: mats } = useMaterials()
  const missing = mats?.filter((m) => m.intervention_id === i.id && m.status !== 'sur_site').length ?? 0
  return (
    <Link to={`/interventions/${i.id}`} className={cn('block rounded-lg border bg-card p-3 shadow-xs transition hover:border-primary/40 hover:shadow-sm', i.priority === 'urgente' && 'border-red-300')}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm font-medium leading-snug">{i.title}</div>
        {i.priority !== 'normale' && <StatusBadge map={PRIORITY_META} value={i.priority} />}
      </div>
      <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3" />{site}{client && ` · ${client}`}</div>
      <div className="mt-1 text-xs text-muted-foreground">{INTERVENTION_TYPE_LABELS[i.type]} · {i.number}</div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-xs"><CalendarDays className="size-3 text-muted-foreground" />{dateRange(i)}</span>
        <Team ids={i.assignees} size="size-6" />
      </div>
      {missing > 0 && i.status !== 'termine' && <div className="mt-2 flex items-center gap-1 text-xs text-[#c2531f]"><Package className="size-3" />{missing} article{missing > 1 ? 's' : ''} à préparer</div>}
    </Link>
  )
}

/** Tout le matériel pas encore sur site, pour les interventions actives */
function MaterialsToPrepare() {
  const { data: list } = useInterventions()
  const { data: mats } = useMaterials()
  const { data: sites } = useSites()
  const invalidate = useInvalidate()
  const active = (list ?? []).filter((i) => ACTIVE.includes(i.status))
  const rows = (mats ?? []).filter((m) => m.status !== 'sur_site' && active.some((i) => i.id === m.intervention_id))
  async function setStatus(id: string, status: MaterialStatus) {
    try { unwrap(await sb.from('intervention_materials').update({ status }).eq('id', id)); await invalidate('materials') } catch (e) { toast.error((e as Error).message) }
  }
  if (!rows.length) return <Card><CardContent className="p-6"><EmptyState icon={Package} title="Rien à préparer">Tout le matériel des chantiers actifs est sur site, ou aucun matériel n’a été prévu.</EmptyState></CardContent></Card>
  return (
    <div className="space-y-4">
      {active.filter((i) => rows.some((m) => m.intervention_id === i.id)).map((i) => (
        <Card key={i.id} className="overflow-hidden">
          <CardHeader className="flex-row items-center justify-between space-y-0 border-b py-3">
            <Link to={`/interventions/${i.id}`} className="hover:underline"><CardTitle className="text-base">{i.title}</CardTitle><div className="text-xs text-muted-foreground">{nameOf(sites, i.site_id)} · {dateRange(i)}</div></Link>
            <StatusBadge map={INTERVENTION_STATUS} value={i.status} />
          </CardHeader>
          <Table>
            <TableBody>
              {rows.filter((m) => m.intervention_id === i.id).map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">{m.label}{m.notes && <div className="text-xs font-normal text-muted-foreground">{m.notes}</div>}</TableCell>
                  <TableCell className="w-28 text-right tabular-nums">{Number(m.quantity).toLocaleString('fr-FR')} {m.unit}</TableCell>
                  <TableCell className="w-40"><NativeSelect value={m.status} onChange={(e) => void setStatus(m.id, e.target.value as MaterialStatus)}>{entries(MATERIAL_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</NativeSelect></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ))}
    </div>
  )
}

// ============================================================================ Création / modification
/** Personnes à qui attribuer une intervention, regroupées par métier */
const TEAM_GROUPS: { label: string; roles: string[] }[] = [
  { label: 'Prestataires', roles: ['electricien', 'technicien_reseau'] },
  { label: 'Intégrateurs', roles: ['integrateur'] },
  { label: 'Administration', roles: ['admin', 'commercial'] }
]

export function InterventionDialog({ open, intervention, defaultSiteId, onClose }: { open: boolean; intervention: Intervention | null; defaultSiteId?: string; onClose(createdId?: string): void }) {
  const invalidate = useInvalidate()
  const { data: sites } = useSites()
  const { data: clients } = useClients()
  const { data: profiles } = useProfiles()
  const blank = { site_id: defaultSiteId ?? '', type: 'installation' as InterventionType, priority: 'normale' as InterventionPriority, title: '', description: '', requested_by: '', planned_start: '', planned_end: '', assignees: [] as string[], access_notes: '', contractor_cost: '' }
  const [f, setF] = React.useState(blank)
  React.useEffect(() => {
    if (!open) return
    setF(intervention ? {
      site_id: intervention.site_id, type: intervention.type, priority: intervention.priority, title: intervention.title, description: intervention.description ?? '',
      requested_by: intervention.requested_by ?? '', planned_start: intervention.planned_start ?? '', planned_end: intervention.planned_end ?? '',
      assignees: intervention.assignees, access_notes: intervention.access_notes ?? '',
      contractor_cost: intervention.contractor_cost != null ? String(intervention.contractor_cost) : ''
    } : blank)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, intervention])
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    try {
      const row = {
        site_id: f.site_id, type: f.type, priority: f.priority, title: f.title.trim(), description: nul(f.description), requested_by: nul(f.requested_by),
        planned_start: f.planned_start || null, planned_end: f.planned_end || f.planned_start || null, assignees: f.assignees, access_notes: nul(f.access_notes),
        contractor_cost: f.contractor_cost.trim() ? Math.round(Number(f.contractor_cost.replace(/\s/g, ''))) || 0 : null,
        ...(intervention ? {} : { status: f.planned_start ? 'planifie' : 'a_planifier' })
      }
      let id = intervention?.id
      if (intervention) unwrap(await sb.from('interventions').update(row).eq('id', intervention.id))
      else id = unwrap<{ id: string }>(await sb.from('interventions').insert(row).select('id').single()).id
      toast.success('Intervention enregistrée')
      await invalidate('interventions', 'intervention')
      onClose(intervention ? undefined : id)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  const team = (profiles ?? []).filter((p) => p.is_active)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader><DialogTitle>{intervention ? `Modifier ${intervention.number}` : 'Nouvelle intervention'}</DialogTitle></DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Site *" className="sm:col-span-2">
              <NativeSelect required value={f.site_id} onChange={(e) => set({ site_id: e.target.value })}>
                <option value="">Choisir…</option>
                {sites?.map((s) => <option key={s.id} value={s.id}>{s.name} — {nameOf(clients, s.client_id)}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Type"><NativeSelect value={f.type} onChange={(e) => set({ type: e.target.value as InterventionType })}>{entries(INTERVENTION_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
            <Field label="Priorité"><NativeSelect value={f.priority} onChange={(e) => set({ priority: e.target.value as InterventionPriority })}>{entries(PRIORITY_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</NativeSelect></Field>
            <Field label="Intitulé *" className="sm:col-span-2"><Input required minLength={2} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="Ex. Ajout de 2 scènes éclairage salon, Pose des caméras extérieures…" /></Field>
            <Field label="Travaux prévus / demande du client" className="sm:col-span-2"><Textarea rows={4} value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
            <Field label="Demandé par"><Input value={f.requested_by} onChange={(e) => set({ requested_by: e.target.value })} placeholder="Client, architecte, électricien…" /></Field>
            <div />
            <Field label="Début prévu"><Input type="date" value={f.planned_start} onChange={(e) => set({ planned_start: e.target.value })} /></Field>
            <Field label="Fin prévue"><Input type="date" min={f.planned_start || undefined} value={f.planned_end} onChange={(e) => set({ planned_end: e.target.value })} /></Field>
            <Field label="Attribuer à" className="sm:col-span-2" hint="Le prestataire choisi (électricien, technicien réseau & vidéo) verra l’intervention dans « Mes interventions » et y fera son relevé.">
              <div className="space-y-3">
                {TEAM_GROUPS.map((g) => {
                  const people = team.filter((p) => g.roles.includes(p.role))
                  if (!people.length) return null
                  return (
                    <div key={g.label}>
                      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</div>
                      <div className="flex flex-wrap gap-2">
                      {people.map((p) => {
                        const on = f.assignees.includes(p.id)
                        return (
                          <label key={p.id} className={cn('flex cursor-pointer items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm', on && 'border-primary bg-primary/10 font-medium')}>
                            <Checkbox className="sr-only" checked={on} onCheckedChange={(v) => set({ assignees: v ? [...f.assignees, p.id] : f.assignees.filter((x) => x !== p.id) })} />
                            <Avatar profile={p} className="size-6 text-[10px]" />{p.full_name}
                            {g.roles.length > 1 && <span className="text-xs font-normal text-muted-foreground">· {ROLE_LABELS[p.role]}</span>}
                          </label>
                        )
                      })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </Field>
            {intervention && (<>
              <Field label="Coût du prestataire (FCFA)" hint="Saisi par le prestataire dans son relevé ; modifiable ici si besoin">
                <Input inputMode="numeric" value={f.contractor_cost} onChange={(e) => set({ contractor_cost: e.target.value.replace(/[^\d\s]/g, '') })} placeholder="Ex. 85 000" />
              </Field>
              <div />
            </>)}
            <Field label="Accès au site, horaires, contact sur place" className="sm:col-span-2"><Textarea rows={2} value={f.access_notes} onChange={(e) => set({ access_notes: e.target.value })} /></Field>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => onClose()}>Annuler</Button><Button type="submit">Enregistrer</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ============================================================================ Fiche intervention
export function InterventionPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const invalidate = useInvalidate()
  const { can } = useAuth()
  const { data: i } = useIntervention(id)
  const { data: sites } = useSites()
  const { data: clients } = useClients()
  const { data: profiles } = useProfiles()
  const [editing, setEditing] = React.useState(false)
  if (!i) return null
  const site = sites?.find((s) => s.id === i.site_id)

  async function setStatus(status: InterventionStatus) {
    try { unwrap(await sb.from('interventions').update({ status }).eq('id', id)); await invalidate('interventions', 'intervention', 'notes') } catch (e) { toast.error((e as Error).message) }
  }
  async function remove() {
    if (!confirm(`Supprimer définitivement ${i!.number} avec son matériel et ses notes ?`)) return
    try { unwrap(await sb.from('interventions').delete().eq('id', id)); await invalidate('interventions'); navigate('/interventions', { replace: true }) } catch (e) { toast.error((e as Error).message) }
  }

  return (
    <>
      <Link to="/interventions" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Chantiers & interventions</Link>
      <PageHeader
        title={i.title}
        description={<span className="inline-flex flex-wrap items-center gap-2"><span className="font-mono text-xs">{i.number}</span> · {INTERVENTION_TYPE_LABELS[i.type]} {i.priority !== 'normale' && <StatusBadge map={PRIORITY_META} value={i.priority} />}</span>}
        actions={<>
          <NativeSelect className="w-auto" value={i.status} onChange={(e) => void setStatus(e.target.value as InterventionStatus)} aria-label="Statut">
            {entries(INTERVENTION_STATUS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </NativeSelect>
          <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Modifier</Button>
          {can('delete') && <Button variant="outline" className="text-destructive" onClick={() => void remove()}><Trash2 /></Button>}
        </>}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ClipboardList className="size-4 text-brand" /> Travaux Prévus</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="whitespace-pre-wrap text-sm">{i.description || <span className="text-muted-foreground">Aucune description.</span>}</p>
              {i.access_notes && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><b>Accès / sur place :</b> <span className="whitespace-pre-wrap">{i.access_notes}</span></div>}
            </CardContent>
          </Card>
          {(i.type === 'inspection' || i.type === 'releve_reseau') && <InspectionPanel intervention={i} mode="bureau" />}
          <MaterialsEditor interventionId={i.id} />
          <NotesPanel interventionId={i.id} />
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Informations</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <InfoRow label="Statut"><StatusBadge map={INTERVENTION_STATUS} value={i.status} /></InfoRow>
              <InfoRow label="Site">{site ? <Link className="font-medium hover:underline" to={`/sites/${site.id}?onglet=chantiers`}>{site.name}</Link> : '—'}</InfoRow>
              <InfoRow label="Client">{site ? <Link className="hover:underline" to={`/clients/${site.client_id}`}>{nameOf(clients, site.client_id)}</Link> : '—'}</InfoRow>
              <InfoRow label="Adresse">{[site?.address, site?.city].filter(Boolean).join(', ') || '—'}</InfoRow>
              <InfoRow label="Prévu">{dateRange(i)}</InfoRow>
              {i.contractor_cost != null && <InfoRow label="Coût électricien (prestataire)"><b>{formatFCFA(i.contractor_cost)}</b></InfoRow>}
              <InfoRow label="Demandé par">{i.requested_by ?? '—'} <span className="text-xs text-muted-foreground">le {formatDate(i.requested_at)}</span></InfoRow>
              {i.completed_at && <InfoRow label="Terminé le">{formatDateTime(i.completed_at)}</InfoRow>}
              <InfoRow label="Créée par">{nameOf(profiles, i.created_by)}</InfoRow>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Users className="size-4 text-brand" /> Équipe</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {!i.assignees.length && <p className="text-sm text-muted-foreground">Équipe à désigner (bouton « Modifier »).</p>}
              {i.assignees.map((pid) => { const p = profiles?.find((x) => x.id === pid); return p && <div key={pid} className="flex items-center gap-2 text-sm"><Avatar profile={p} className="size-7 text-[10px]" />{p.full_name}{p.phone && <span className="ml-auto text-xs text-muted-foreground">{p.phone}</span>}</div> })}
            </CardContent>
          </Card>
        </div>
      </div>
      <InterventionDialog open={editing} intervention={i} onClose={() => setEditing(false)} />
    </>
  )
}

function MaterialsEditor({ interventionId }: { interventionId: string }) {
  const invalidate = useInvalidate()
  const { data: mats } = useMaterials(interventionId)
  const { data: catalog } = useCatalog(true)
  const [draft, setDraft] = React.useState({ catalog: '', label: '', quantity: '1', unit: 'u' })
  async function add(e: React.FormEvent) {
    e.preventDefault()
    const item = catalog?.find((c) => c.id === draft.catalog)
    const label = draft.label.trim() || item?.label
    if (!label) return toast.error('Choisissez un article du catalogue ou saisissez un libellé')
    try {
      unwrap(await sb.from('intervention_materials').insert({
        intervention_id: interventionId, catalog_item_id: item?.id ?? null, label, quantity: Number(draft.quantity.replace(',', '.')) || 1,
        unit: item?.unit ?? (draft.unit || 'u'), position: (mats?.length ?? 0) + 1
      }))
      setDraft({ catalog: '', label: '', quantity: '1', unit: 'u' })
      await invalidate('materials')
    } catch (err) { toast.error((err as Error).message) }
  }
  async function patch(id: string, p: Record<string, unknown>) {
    try { unwrap(await sb.from('intervention_materials').update(p).eq('id', id)); await invalidate('materials') } catch (e) { toast.error((e as Error).message) }
  }
  async function remove(id: string) {
    try { unwrap(await sb.from('intervention_materials').delete().eq('id', id)); await invalidate('materials') } catch (e) { toast.error((e as Error).message) }
  }
  const ready = mats?.filter((m) => m.status === 'sur_site').length ?? 0
  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base"><ListChecks className="size-4 text-brand" /> Matériel Nécessaire</CardTitle>
        {!!mats?.length && <Badge variant={ready === mats.length ? 'success' : 'warning'}>{ready}/{mats.length} sur site</Badge>}
      </CardHeader>
      {!!mats?.length && (
        <Table>
          <TableHeader><TableRow><TableHead>Article</TableHead><TableHead className="w-28 text-right">Qté</TableHead><TableHead className="w-40">État</TableHead><TableHead className="w-10" /></TableRow></TableHeader>
          <TableBody>
            {mats.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-medium">{m.label}</TableCell>
                <TableCell className="text-right tabular-nums">{Number(m.quantity).toLocaleString('fr-FR')} {m.unit}</TableCell>
                <TableCell><NativeSelect value={m.status} onChange={(e) => void patch(m.id, { status: e.target.value })}>{entries(MATERIAL_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</NativeSelect></TableCell>
                <TableCell><Button size="icon" variant="ghost" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => void remove(m.id)} aria-label="Retirer"><Trash2 /></Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <CardContent className={cn('pt-4', !!mats?.length && 'border-t')}>
        <form onSubmit={add} className="grid gap-2 sm:grid-cols-[1.4fr_1.4fr_90px_auto]">
          <NativeSelect aria-label="Article du catalogue" value={draft.catalog} onChange={(e) => setDraft({ ...draft, catalog: e.target.value })}>
            <option value="">Du catalogue…</option>
            {catalog?.map((c) => <option key={c.id} value={c.id}>{c.category} · {c.label}</option>)}
          </NativeSelect>
          <Input aria-label="Ou libellé libre" placeholder="… ou saisie libre (câble, escabeau…)" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
          <Input aria-label="Quantité" inputMode="decimal" value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} />
          <Button type="submit" variant="outline"><Plus /> Ajouter</Button>
        </form>
      </CardContent>
    </Card>
  )
}

export function NotesPanel({ interventionId }: { interventionId: string }) {
  const invalidate = useInvalidate()
  const { profile, can } = useAuth()
  const { data: notes } = useNotes(interventionId)
  const { data: profiles } = useProfiles()
  const [body, setBody] = React.useState('')
  async function post(e: React.FormEvent) {
    e.preventDefault()
    if (!body.trim()) return
    try {
      unwrap(await sb.from('intervention_notes').insert({ intervention_id: interventionId, author_id: profile!.id, body: body.trim() }))
      setBody('')
      await invalidate('notes')
    } catch (err) { toast.error((err as Error).message) }
  }
  async function remove(id: string) {
    try { unwrap(await sb.from('intervention_notes').delete().eq('id', id)); await invalidate('notes') } catch (e) { toast.error((e as Error).message) }
  }
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><MessageSquare className="size-4 text-brand" /> Notes de l’Équipe</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={post} className="flex gap-2">
          <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Info pour l’équipe : avancement, point bloquant, consigne du client…"
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void post(e) }} />
          <Button type="submit" className="self-end" aria-label="Publier"><Send /></Button>
        </form>
        <ul className="space-y-3">
          {notes?.map((n) => {
            const a = profiles?.find((p) => p.id === n.author_id)
            const system = n.body.startsWith('Statut : ')
            return (
              <li key={n.id} className="group flex gap-3">
                <Avatar profile={a} className="size-8 text-[10px]" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-muted-foreground"><span className="font-medium text-foreground">{a?.full_name ?? '—'}</span> · {formatDateTime(n.created_at)}</div>
                  <p className={cn('whitespace-pre-wrap text-sm', system && 'italic text-muted-foreground')}>{n.body}</p>
                </div>
                {(n.author_id === profile?.id || can('delete')) && !system && (
                  <Button size="icon" variant="ghost" className="size-7 opacity-0 transition group-hover:opacity-100" onClick={() => void remove(n.id)} aria-label="Supprimer la note"><Trash2 /></Button>
                )}
              </li>
            )
          })}
          {!notes?.length && <li className="text-sm text-muted-foreground">Aucune note pour le moment.</li>}
        </ul>
      </CardContent>
    </Card>
  )
}

// ============================================================================ Onglet de la fiche site
export function SiteInterventionsPanel({ siteId }: { siteId: string }) {
  const { data: list } = useInterventions(siteId)
  const [creating, setCreating] = React.useState(false)
  const navigate = useNavigate()
  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Chantiers & Interventions ({list?.length ?? 0})</CardTitle>
        <Button size="sm" onClick={() => setCreating(true)}><Plus /> Nouvelle intervention</Button>
      </CardHeader>
      {!list?.length ? <CardContent><EmptyState icon={HardHat} title="Aucune intervention sur ce site">Installation, demande de modification du client, maintenance, dépannage…</EmptyState></CardContent> : (
        <Table>
          <TableHeader><TableRow><TableHead>Intervention</TableHead><TableHead>Type</TableHead><TableHead>Prévu</TableHead><TableHead>Statut</TableHead></TableRow></TableHeader>
          <TableBody>
            {list.map((i) => (
              <TableRow key={i.id} className="cursor-pointer" onClick={() => navigate(`/interventions/${i.id}`)}>
                <TableCell><div className="font-medium">{i.title}</div><div className="text-xs text-muted-foreground">{i.number}</div></TableCell>
                <TableCell className="text-sm">{INTERVENTION_TYPE_LABELS[i.type]}</TableCell>
                <TableCell className="text-sm">{dateRange(i)}</TableCell>
                <TableCell><StatusBadge map={INTERVENTION_STATUS} value={i.status} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <InterventionDialog open={creating} intervention={null} defaultSiteId={siteId} onClose={(id) => { setCreating(false); if (id) navigate(`/interventions/${id}`) }} />
    </Card>
  )
}
