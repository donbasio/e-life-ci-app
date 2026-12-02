import * as React from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, CalendarClock, Check, FilePlus2, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { formatDate, formatFCFA } from '@/lib/format'
import { sb, unwrap } from '@/lib/supabase'
import { nameOf, useClients, useInvalidate, useSites } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { entries, INSTALLATION_LABELS, PLATFORM_LABELS, QUOTE_STATUS, solutionsLabel, QUOTE_TYPE_LABELS, RENEWAL_LABELS, SITE_STATUS, SITE_STATUS_CHOICES, INVOICE_STATUS, PAYMENT_STATUS } from '@/lib/labels'
import type { InstallationType, Invoice, Platform, Quote, Renewal, RenewalKind, Site, SiteStatus } from '@/lib/types'
import { cn } from '@/lib/utils'
import { EmptyState, PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { StatusBadge } from '@/components/StatusBadge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { FilterBar, InfoRow, SolutionsDots, SolutionsPicker } from '@/components/ui-kit'
import { VaultPanel } from '../vault/VaultPanel'
import { SiteFiles } from './SiteFiles'
import { SiteSupervisionPanel } from '../supervision/SiteSupervisionPanel'
import { SiteInterventionsPanel } from '../interventions/InterventionPages'

const nul = (v: string) => (v.trim() ? v.trim() : null)
const today = () => new Date().toISOString().slice(0, 10)
const in30 = () => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)

export function SitesPage() {
  const navigate = useNavigate()
  const { data: sites, isLoading } = useSites()
  const { data: clients } = useClients()
  const [platform, setPlatform] = React.useState<Platform | 'tous'>('tous')
  const [status, setStatus] = React.useState<SiteStatus | 'actifs' | 'tous'>('actifs')
  const [creating, setCreating] = React.useState(false)
  const list = sites?.filter((s) => (platform === 'tous' || (s.solutions?.length ? s.solutions : [s.platform]).includes(platform))
    && (status === 'tous' || (status === 'actifs' ? s.status !== 'archive' : s.status === status)))
  return (
    <>
      <PageHeader title="Sites & installations" description="Villas, appartements, bureaux et immeubles équipés ou en projet." actions={<Button onClick={() => setCreating(true)}><Plus /> Nouveau site</Button>} />
      <div className="mb-4 flex flex-col gap-2">
        <FilterBar<Platform | 'tous'> value={platform} onChange={setPlatform} options={[['tous', 'Toutes solutions'], ...entries(PLATFORM_LABELS)]} />
        <FilterBar<SiteStatus | 'actifs' | 'tous'> value={status} onChange={setStatus} options={[['actifs', 'Actifs'], ...SITE_STATUS_CHOICES.map(([k, m]) => [k, m.label] as [SiteStatus, string]), ['tous', 'Tous']]} />
      </div>
      <Card className="overflow-hidden">
        {!isLoading && !list?.length ? <div className="p-6"><EmptyState icon={MapPin} title="Aucun site" /></div> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Site</TableHead><TableHead>Client</TableHead><TableHead>Solutions</TableHead><TableHead>Type</TableHead><TableHead>Mise en service</TableHead><TableHead>Statut</TableHead></TableRow></TableHeader>
              <TableBody>
                {list?.map((s) => (
                  <TableRow key={s.id} className="cursor-pointer" onClick={() => navigate(`/sites/${s.id}`)}>
                    <TableCell className="font-medium">{s.name}<div className="text-xs font-normal text-muted-foreground">{[s.address, s.city].filter(Boolean).join(', ')}</div></TableCell>
                    <TableCell>{nameOf(clients, s.client_id)}</TableCell>
                    <TableCell><SolutionsDots site={s} /></TableCell>
                    <TableCell className="text-muted-foreground">{INSTALLATION_LABELS[s.installation_type]}</TableCell>
                    <TableCell>{formatDate(s.commissioned_at)}</TableCell>
                    <TableCell><StatusBadge map={SITE_STATUS} value={s.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
      <SiteDialog open={creating} site={null} onClose={(id) => { setCreating(false); if (id) navigate(`/sites/${id}`) }} />
    </>
  )
}

export function SiteDialog({ open, site, defaultClientId, onClose }: { open: boolean; site: Site | null; defaultClientId?: string; onClose(createdId?: string): void }) {
  const invalidate = useInvalidate()
  const { data: clients } = useClients()
  const blank = { client_id: defaultClientId ?? '', name: '', address: '', city: 'Abidjan', installation_type: 'residentiel' as InstallationType, solutions: ['loxone'] as Platform[], status: 'etude' as SiteStatus, commissioned_at: '', maintenance_until: '', notes: '' }
  const [f, setF] = React.useState(blank)
  React.useEffect(() => {
    if (!open) return
    setF(site ? { client_id: site.client_id, name: site.name, address: site.address ?? '', city: site.city ?? '', installation_type: site.installation_type, solutions: site.solutions?.length ? site.solutions : [site.platform], status: site.status, commissioned_at: site.commissioned_at ?? '', maintenance_until: site.maintenance_until ?? '', notes: site.notes ?? '' } : blank)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, site])
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const fromClient = !site && !!defaultClientId
  const again = React.useRef(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (site && f.client_id !== site.client_id) {
      const to = clients?.find((c) => c.id === f.client_id)?.name ?? 'un autre client'
      if (!confirm(`Transférer le site « ${site.name} » vers ${to} ?\nLes devis et factures déjà établis restent au nom de l’ancien client.`)) return
    }
    try {
      const row = { client_id: f.client_id, name: f.name.trim(), address: nul(f.address), city: nul(f.city), installation_type: f.installation_type, solutions: f.solutions, platform: f.solutions[0], status: f.status, commissioned_at: f.commissioned_at || null, maintenance_until: f.maintenance_until || null, notes: nul(f.notes) }
      let id = site?.id
      if (site) unwrap(await sb.from('sites').update(row).eq('id', site.id))
      else id = unwrap<{ id: string }>(await sb.from('sites').insert(row).select('id').single()).id
      toast.success(`Site « ${row.name} » enregistré`)
      await invalidate('sites', 'kpis')
      if (again.current) {
        again.current = false
        setF({ ...blank, city: f.city, solutions: f.solutions, installation_type: f.installation_type })
        return
      }
      onClose(site ? undefined : id)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader><DialogTitle>{site ? 'Modifier le site' : 'Nouveau site / installation'}</DialogTitle></DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Client *" className="sm:col-span-2">
              <NativeSelect required disabled={fromClient} value={f.client_id} onChange={(e) => set({ client_id: e.target.value })}>
                <option value="">Choisir…</option>
                {clients?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Nom du site *"><Input required value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Villa Cocody, Bureaux Plateau…" /></Field>
            <Field label="Type d’installation"><NativeSelect value={f.installation_type} onChange={(e) => set({ installation_type: e.target.value as InstallationType })}>{entries(INSTALLATION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
            <Field label="Adresse"><Input value={f.address} onChange={(e) => set({ address: e.target.value })} /></Field>
            <Field label="Ville"><Input value={f.city} onChange={(e) => set({ city: e.target.value })} /></Field>
            <Field label="Solutions installées (plusieurs choix possibles)" className="sm:col-span-2"><SolutionsPicker value={f.solutions} onChange={(solutions) => set({ solutions })} /></Field>
            <Field label="Statut"><NativeSelect value={f.status} onChange={(e) => set({ status: e.target.value as SiteStatus })}>{SITE_STATUS_CHOICES.map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</NativeSelect></Field>
            <Field label="Date de mise en service"><Input type="date" value={f.commissioned_at} onChange={(e) => set({ commissioned_at: e.target.value })} /></Field>
            <p className="self-end pb-2 text-xs text-muted-foreground">Contrat de maintenance, Nabu Casa, DNS… : dans « Échéances & renouvellements » de la fiche du site.</p>
            <Field label="Notes" className="sm:col-span-2"><Textarea rows={3} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onClose()}>Annuler</Button>
            {fromClient && <Button type="submit" variant="secondary" onClick={() => { again.current = true }}>Enregistrer et ajouter un autre</Button>}
            <Button type="submit" onClick={() => { again.current = false }}>Enregistrer</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function SitePage() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const invalidate = useInvalidate()
  const { can } = useAuth()
  const { data: sites } = useSites()
  const { data: clients } = useClients()
  const site = sites?.find((s) => s.id === id)
  const [editing, setEditing] = React.useState(false)
  const [renewal, setRenewal] = React.useState<Renewal | null | undefined>(undefined)
  const tab = params.get('onglet') ?? 'fiche'
  const { data: renewals } = useQuery({ queryKey: ['renewals', id], queryFn: async () => unwrap<Renewal[]>(await sb.from('site_renewals').select('*').eq('site_id', id).order('due_date')) })
  const { data: quotes } = useQuery({
    queryKey: ['site-quotes', id], enabled: can('billing.access'),
    queryFn: async () => unwrap<Quote[]>(await sb.from('quotes').select('*').eq('site_id', id).order('created_at', { ascending: false }))
  })
  const { data: invoices } = useQuery({
    queryKey: ['site-invoices', id], enabled: can('billing.access'),
    queryFn: async () => unwrap<Invoice[]>(await sb.from('invoices').select('*').eq('site_id', id).order('created_at', { ascending: false }))
  })
  if (!site) return null
  // contrat de maintenance : prochaine échéance « maintenance » non renouvelée (sinon la dernière)
  const maintenance = renewals?.filter((r) => r.kind === 'maintenance').sort((a, b) => Number(a.done) - Number(b.done) || b.due_date.localeCompare(a.due_date))[0]

  async function toggleDone(r: Renewal) {
    unwrap(await sb.from('site_renewals').update({ done: !r.done }).eq('id', r.id))
    await invalidate('renewals', 'kpis', 'renewals-due')
  }
  async function removeSite() {
    if (!confirm(`Supprimer définitivement le site « ${site!.name} » avec ses accès, fichiers et échéances ?`)) return
    try {
      unwrap(await sb.from('sites').delete().eq('id', id))
      toast.success('Site supprimé')
      await invalidate('sites', 'kpis')
      navigate('/sites', { replace: true })
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2"><Link to="/sites"><ArrowLeft /> Sites</Link></Button>
      <PageHeader
        title={site.name}
        description={<span className="inline-flex flex-wrap items-center gap-2"><StatusBadge map={SITE_STATUS} value={site.status} /><SolutionsDots site={site} /> · <Link className="hover:underline" to={`/clients/${site.client_id}`}>{nameOf(clients, site.client_id)}</Link></span>}
        actions={<>
          <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Modifier</Button>
          {can('delete') && <Button variant="outline" className="text-destructive" onClick={() => void removeSite()}><Trash2 /> Supprimer</Button>}
          {can('billing.access') && <Button asChild><Link to={`/devis/nouveau?client=${site.client_id}&site=${site.id}`}><FilePlus2 /> Nouveau devis</Link></Button>}
        </>}
      />
      <Tabs value={tab} onValueChange={(v) => setParams({ onglet: v }, { replace: true })}>
        <TabsList className="mb-2 flex h-auto flex-wrap">
          <TabsTrigger value="fiche">Fiche technique</TabsTrigger>
          {can('vault.access') && <TabsTrigger value="acces">Coffre-fort des accès</TabsTrigger>}
          <TabsTrigger value="chantiers">Chantiers</TabsTrigger>
          {can('supervision.access') && <TabsTrigger value="supervision">Supervision</TabsTrigger>}
          <TabsTrigger value="fichiers">Fichiers</TabsTrigger>
          {can('billing.access') && <TabsTrigger value="commercial">Devis & factures</TabsTrigger>}
        </TabsList>
        <TabsContent value="fiche">
          <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
            <Card>
              <CardHeader><CardTitle className="text-base">Installation</CardTitle></CardHeader>
              <CardContent>
                <dl className="divide-y">
                  <InfoRow label="Adresse">{[site.address, site.city].filter(Boolean).join(', ') || '—'}</InfoRow>
                  <InfoRow label="Type">{INSTALLATION_LABELS[site.installation_type]}</InfoRow>
                  <InfoRow label={site.solutions?.length > 1 ? 'Solutions' : 'Solution'}>{solutionsLabel(site)}</InfoRow>
                  <InfoRow label="Mise en service">{formatDate(site.commissioned_at)}</InfoRow>
                  <InfoRow label="Contrat de maintenance">{maintenance ? `jusqu’au ${formatDate(maintenance.due_date)}` : <span className="text-muted-foreground">aucun (à ajouter dans les échéances)</span>}</InfoRow>
                </dl>
                {site.notes && <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{site.notes}</p>}
              </CardContent>
            </Card>
            <Card className="overflow-hidden">
              <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="size-4" /> Échéances & renouvellements</CardTitle><Button size="sm" variant="outline" onClick={() => setRenewal(null)}><Plus /> Ajouter</Button></CardHeader>
              <Table>
                <TableHeader><TableRow><TableHead>Échéance</TableHead><TableHead>Type</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Montant</TableHead><TableHead className="w-28" /></TableRow></TableHeader>
                <TableBody>
                  {renewals?.map((r) => {
                    const late = !r.done && r.due_date < today()
                    const soon = !r.done && !late && r.due_date <= in30()
                    return (
                      <TableRow key={r.id} className={cn(r.done && 'opacity-50')}>
                        <TableCell className="font-medium">{r.label}{r.notes && <div className="text-xs font-normal text-muted-foreground">{r.notes}</div>}</TableCell>
                        <TableCell className="text-muted-foreground">{RENEWAL_LABELS[r.kind]}</TableCell>
                        <TableCell>{late ? <Badge variant="danger">{formatDate(r.due_date)}</Badge> : soon ? <Badge variant="warning">{formatDate(r.due_date)}</Badge> : formatDate(r.due_date)}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.amount ? formatFCFA(r.amount) : '—'}</TableCell>
                        <TableCell className="text-right">
                          <Button size="icon" variant="ghost" className="size-8" title={r.done ? 'Rouvrir' : 'Marquer renouvelé'} onClick={() => void toggleDone(r)}><Check className={r.done ? 'text-[#69BE28]' : ''} /></Button>
                          <Button size="icon" variant="ghost" className="size-8" onClick={() => setRenewal(r)}><Pencil /></Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                  {!renewals?.length && <TableRow><TableCell colSpan={5} className="py-6 text-center text-muted-foreground">Nabu Casa, DNS Loxone, maintenance… (alertes 30 jours avant)</TableCell></TableRow>}
                </TableBody>
              </Table>
            </Card>
          </div>
        </TabsContent>
        {can('vault.access') && <TabsContent value="acces"><VaultPanel siteId={id} focusId={params.get('bloc')} /></TabsContent>}
        <TabsContent value="chantiers"><SiteInterventionsPanel siteId={id} /></TabsContent>
        {can('supervision.access') && <TabsContent value="supervision"><SiteSupervisionPanel siteId={id} siteName={site.name} /></TabsContent>}
        <TabsContent value="fichiers"><SiteFiles siteId={id} /></TabsContent>
        {can('billing.access') && (
          <TabsContent value="commercial">
            <Card className="overflow-hidden">
              <Table>
                <TableHeader><TableRow><TableHead>Document</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Montant TTC</TableHead><TableHead>Statut</TableHead></TableRow></TableHeader>
                <TableBody>
                  {quotes?.map((q) => <TableRow key={q.id}><TableCell><Link className="font-medium hover:underline" to={`/devis/${q.id}`}>{QUOTE_TYPE_LABELS[q.doc_type]} {q.number}</Link><div className="text-xs text-muted-foreground">{q.title}</div></TableCell><TableCell>{formatDate(q.issue_date)}</TableCell><TableCell className="text-right tabular-nums">{formatFCFA(q.total_ttc)}</TableCell><TableCell><StatusBadge map={QUOTE_STATUS} value={q.status} /></TableCell></TableRow>)}
                  {invoices?.map((v) => <TableRow key={v.id}><TableCell><Link className="font-medium hover:underline" to={`/factures/${v.id}`}>Facture {v.number ?? '(brouillon)'}</Link><div className="text-xs text-muted-foreground">{v.title}</div></TableCell><TableCell>{formatDate(v.issue_date)}</TableCell><TableCell className="text-right tabular-nums">{formatFCFA(v.total_ttc)}</TableCell><TableCell>{v.status === 'emise' ? <StatusBadge map={PAYMENT_STATUS} value={v.payment_status} /> : <StatusBadge map={INVOICE_STATUS} value={v.status} />}</TableCell></TableRow>)}
                  {!quotes?.length && !invoices?.length && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">Aucun devis ni facture pour ce site.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>
        )}
      </Tabs>
      <SiteDialog open={editing} site={site} onClose={() => setEditing(false)} />
      <RenewalDialog siteId={id} renewal={renewal} onClose={() => setRenewal(undefined)} />
    </>
  )
}

function RenewalDialog({ siteId, renewal, onClose }: { siteId: string; renewal: Renewal | null | undefined; onClose(): void }) {
  const invalidate = useInvalidate()
  const [f, setF] = React.useState({ kind: 'nabu_casa' as RenewalKind, label: '', due_date: '', amount: '', notes: '' })
  React.useEffect(() => {
    if (renewal === undefined) return
    setF(renewal ? { kind: renewal.kind, label: renewal.label, due_date: renewal.due_date, amount: renewal.amount ? String(renewal.amount) : '', notes: renewal.notes ?? '' } : { kind: 'nabu_casa', label: 'Abonnement Nabu Casa', due_date: '', amount: '', notes: '' })
  }, [renewal])
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    try {
      const row = { site_id: siteId, kind: f.kind, label: f.label.trim(), due_date: f.due_date, amount: f.amount ? Number(f.amount) : null, notes: f.notes.trim() || null }
      if (renewal) unwrap(await sb.from('site_renewals').update(row).eq('id', renewal.id))
      else unwrap(await sb.from('site_renewals').insert(row))
      await invalidate('renewals', 'kpis', 'renewals-due')
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  async function remove() {
    if (!renewal || !confirm('Supprimer cette échéance ?')) return
    unwrap(await sb.from('site_renewals').delete().eq('id', renewal.id))
    await invalidate('renewals', 'kpis', 'renewals-due')
    onClose()
  }
  return (
    <Dialog open={renewal !== undefined} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader><DialogTitle>{renewal ? 'Modifier l’échéance' : 'Nouvelle échéance'}</DialogTitle></DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type"><NativeSelect value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as RenewalKind, label: f.label || RENEWAL_LABELS[e.target.value as RenewalKind] })}>{entries(RENEWAL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
            <Field label="Date d’échéance *"><Input type="date" required value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></Field>
            <Field label="Libellé *" className="sm:col-span-2"><Input required value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
            <Field label="Montant (FCFA)"><Input type="number" min={0} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            <Field label="Notes"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
          </div>
          <DialogFooter>
            {renewal && <Button type="button" variant="ghost" className="mr-auto text-destructive" onClick={() => void remove()}><Trash2 /> Supprimer</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button><Button type="submit">Enregistrer</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
