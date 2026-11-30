import * as React from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, FilePlus2, MapPin, Pencil, Plus, Search, Trash2, UserSquare2, X } from 'lucide-react'
import { formatDate, formatFCFA } from '@/lib/format'
import { sb, unwrap } from '@/lib/supabase'
import { useClients, useInvalidate, useSites } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { CLIENT_TYPE_LABELS, CONTACT_ROLE_LABELS, entries, INSTALLATION_LABELS, INVOICE_STATUS, PAYMENT_STATUS, PLATFORM_COLORS, PLATFORM_LABELS, QUOTE_STATUS, QUOTE_TYPE_LABELS, SITE_STATUS } from '@/lib/labels'
import type { Client, ClientType, Contact, ContactRole, InstallationType, Invoice, Platform, Quote } from '@/lib/types'
import { EmptyState, PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { StatusBadge } from '@/components/StatusBadge'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { InfoRow, PlatformDot } from '@/components/ui-kit'
import { SiteDialog } from '../sites/SitePages'

const nul = (v: string) => (v.trim() ? v.trim() : null)

export function ClientsPage() {
  const navigate = useNavigate()
  const { data, isLoading } = useClients()
  const { data: sites } = useSites()
  const [search, setSearch] = React.useState('')
  const [creating, setCreating] = React.useState(false)
  const s = search.trim().toLowerCase()
  const list = data?.filter((c) => !s || [c.name, c.phone, c.ncc, c.email].some((v) => v?.toLowerCase().includes(s)))
  return (
    <>
      <PageHeader title="Clients" description="Particuliers (villa, appartement), entreprises et promoteurs." actions={<Button onClick={() => setCreating(true)}><Plus /> Nouveau client</Button>} />
      <div className="relative mb-4 w-full max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" placeholder="Nom, téléphone, NCC…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <Card className="overflow-hidden">
        {!isLoading && !list?.length ? <div className="p-6"><EmptyState icon={UserSquare2} title="Aucun client" /></div> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Client</TableHead><TableHead>Type</TableHead><TableHead>Téléphone</TableHead><TableHead>Email</TableHead><TableHead className="text-right">Sites</TableHead></TableRow></TableHeader>
              <TableBody>
                {list?.map((c) => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => navigate(`/clients/${c.id}`)}>
                    <TableCell className="font-medium">{c.name}{c.ncc && <div className="text-xs font-normal text-muted-foreground">NCC {c.ncc}</div>}</TableCell>
                    <TableCell><Badge variant={c.type === 'entreprise' ? 'info' : 'slate'}>{CLIENT_TYPE_LABELS[c.type]}</Badge></TableCell>
                    <TableCell>{c.phone ?? '—'}</TableCell>
                    <TableCell className="text-muted-foreground">{c.email ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{sites?.filter((x) => x.client_id === c.id).length ?? 0}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
      <ClientDialog open={creating} client={null} onClose={(id) => { setCreating(false); if (id) navigate(`/clients/${id}`) }} />
    </>
  )
}

type SiteDraft = { name: string; address: string; city: string; platform: Platform; installation_type: InstallationType }
const blankSite = (city = 'Abidjan'): SiteDraft => ({ name: '', address: '', city, platform: 'loxone', installation_type: 'residentiel' })

export function ClientDialog({ open, client, onClose }: { open: boolean; client: Client | null; onClose(createdId?: string): void }) {
  const invalidate = useInvalidate()
  const blank = { type: 'particulier' as ClientType, name: '', ncc: '', rccm: '', phone: '', email: '', address: '', city: 'Abidjan', notes: '' }
  const [f, setF] = React.useState(blank)
  const [newSites, setNewSites] = React.useState<SiteDraft[]>([])
  React.useEffect(() => {
    if (!open) return
    setNewSites(client ? [] : [blankSite()])
    setF(client ? { type: client.type, name: client.name, ncc: client.ncc ?? '', rccm: client.rccm ?? '', phone: client.phone ?? '', email: client.email ?? '', address: client.address ?? '', city: client.city ?? '', notes: client.notes ?? '' } : blank)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, client])
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    try {
      const row = { type: f.type, name: f.name.trim(), ncc: nul(f.ncc)?.toUpperCase() ?? null, rccm: nul(f.rccm), phone: nul(f.phone), email: nul(f.email), address: nul(f.address), city: nul(f.city), notes: nul(f.notes) }
      let id = client?.id
      if (client) unwrap(await sb.from('clients').update(row).eq('id', client.id))
      else id = unwrap<{ id: string }>(await sb.from('clients').insert(row).select('id').single()).id
      const sitesRows = client ? [] : newSites.filter((x) => x.name.trim()).map((x) => ({
        client_id: id, name: x.name.trim(), address: nul(x.address), city: nul(x.city),
        platform: x.platform, installation_type: x.installation_type
      }))
      if (sitesRows.length) {
        try {
          unwrap(await sb.from('sites').insert(sitesRows))
        } catch (err) {
          toast.error(`Client créé, mais les sites n’ont pas pu être ajoutés : ${(err as Error).message}`)
        }
      }
      toast.success(sitesRows.length ? `Client enregistré avec ${sitesRows.length} site${sitesRows.length > 1 ? 's' : ''}` : 'Client enregistré')
      await invalidate('clients', 'sites', 'kpis')
      onClose(client ? undefined : id)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader><DialogTitle>{client ? 'Modifier le client' : 'Nouveau client'}</DialogTitle></DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type"><NativeSelect value={f.type} onChange={(e) => set({ type: e.target.value as ClientType })}>{entries(CLIENT_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
            <Field label={f.type === 'entreprise' ? 'Raison sociale *' : 'Nom complet *'}><Input required value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
            {f.type === 'entreprise' && (<>
              <Field label="NCC (compte contribuable) *"><Input required value={f.ncc} onChange={(e) => set({ ncc: e.target.value })} /></Field>
              <Field label="RCCM"><Input value={f.rccm} onChange={(e) => set({ rccm: e.target.value })} /></Field>
            </>)}
            <Field label="Téléphone"><Input value={f.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="+225 07 …" /></Field>
            <Field label="Email"><Input type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></Field>
            <Field label="Adresse"><Input value={f.address} onChange={(e) => set({ address: e.target.value })} /></Field>
            <Field label="Ville"><Input value={f.city} onChange={(e) => set({ city: e.target.value })} /></Field>
            <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
          </div>
          {!client && (
            <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">Sites / installations du client</div>
                  <div className="text-xs text-muted-foreground">Facultatif : laissez le nom vide pour ignorer. D’autres sites pourront être ajoutés depuis la fiche client.</div>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => setNewSites((l) => [...l, blankSite(f.city)])}><Plus /> Site</Button>
              </div>
              {newSites.map((x, i) => {
                const upd = (p: Partial<SiteDraft>) => setNewSites((l) => l.map((y, j) => (j === i ? { ...y, ...p } : y)))
                return (
                  <div key={i} className="grid gap-2 rounded-md border bg-background p-2 sm:grid-cols-[1.3fr_1.3fr_1fr_1fr_auto]">
                    <Input aria-label="Nom du site" placeholder={i === 0 ? 'Nom du site (ex. Villa Cocody)' : 'Nom du site'} value={x.name} onChange={(e) => upd({ name: e.target.value })} />
                    <Input aria-label="Adresse du site" placeholder="Adresse / quartier" value={x.address} onChange={(e) => upd({ address: e.target.value })} />
                    <NativeSelect aria-label="Plateforme" value={x.platform} onChange={(e) => upd({ platform: e.target.value as Platform })}>{entries(PLATFORM_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect>
                    <NativeSelect aria-label="Type d’installation" value={x.installation_type} onChange={(e) => upd({ installation_type: e.target.value as InstallationType })}>{entries(INSTALLATION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect>
                    <Button type="button" size="icon" variant="ghost" className="text-muted-foreground hover:text-destructive" aria-label="Retirer ce site" onClick={() => setNewSites((l) => l.filter((_, j) => j !== i))}><X /></Button>
                  </div>
                )
              })}
            </div>
          )}
          <DialogFooter><Button type="button" variant="outline" onClick={() => onClose()}>Annuler</Button><Button type="submit">Enregistrer</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ClientPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const invalidate = useInvalidate()
  const { can } = useAuth()
  const { data: clients } = useClients()
  const { data: sites } = useSites()
  const c = clients?.find((x) => x.id === id)
  const [editing, setEditing] = React.useState(false)
  const [contact, setContact] = React.useState<Contact | null | undefined>(undefined)
  const [newSite, setNewSite] = React.useState(false)
  const { data: contacts } = useQuery({ queryKey: ['contacts', id], queryFn: async () => unwrap<Contact[]>(await sb.from('client_contacts').select('*').eq('client_id', id).order('role')) })
  const { data: docs } = useQuery({
    queryKey: ['client-docs', id],
    enabled: can('billing.access'),
    queryFn: async () => ({
      quotes: unwrap<Quote[]>(await sb.from('quotes').select('*').eq('client_id', id).order('created_at', { ascending: false })),
      invoices: unwrap<Invoice[]>(await sb.from('invoices').select('*').eq('client_id', id).order('created_at', { ascending: false }))
    })
  })
  if (!c) return null
  const clientSites = sites?.filter((s) => s.client_id === id) ?? []
  const due = docs?.invoices.filter((i) => i.status === 'emise').reduce((a, i) => a + Number(i.total_ttc) - Number(i.amount_credited) - Number(i.amount_paid), 0) ?? 0

  async function removeClient() {
    if (!confirm(`Supprimer définitivement le client « ${c!.name} » ?`)) return
    try {
      unwrap(await sb.from('client_contacts').delete().eq('client_id', id))
      unwrap(await sb.from('clients').delete().eq('id', id))
      toast.success('Client supprimé')
      await invalidate('clients')
      navigate('/clients', { replace: true })
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  async function removeContact(ct: Contact) {
    if (!confirm(`Retirer le contact ${ct.name} ?`)) return
    unwrap(await sb.from('client_contacts').delete().eq('id', ct.id))
    await invalidate('contacts')
  }

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2"><Link to="/clients"><ArrowLeft /> Clients</Link></Button>
      <PageHeader title={c.name} description={CLIENT_TYPE_LABELS[c.type]} actions={<>
        <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Modifier</Button>
        {can('delete') && <Button variant="outline" className="text-destructive" onClick={() => void removeClient()}><Trash2 /> Supprimer</Button>}
        {can('billing.access') && <Button asChild><Link to={`/devis/nouveau?client=${c.id}`}><FilePlus2 /> Nouveau devis</Link></Button>}
      </>} />
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Coordonnées</CardTitle></CardHeader>
            <CardContent>
              <dl className="divide-y">
                {c.ncc && <InfoRow label="NCC">{c.ncc}</InfoRow>}
                {c.rccm && <InfoRow label="RCCM">{c.rccm}</InfoRow>}
                <InfoRow label="Téléphone">{c.phone ?? '—'}</InfoRow>
                <InfoRow label="Email">{c.email ?? '—'}</InfoRow>
                <InfoRow label="Adresse">{[c.address, c.city].filter(Boolean).join(', ') || '—'}</InfoRow>
                {can('billing.access') && <InfoRow label="Reste dû"><span className={due > 0 ? 'text-red-700' : ''}>{formatFCFA(due)}</span></InfoRow>}
              </dl>
              {c.notes && <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{c.notes}</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle className="text-base">Contacts</CardTitle><Button size="sm" variant="outline" onClick={() => setContact(null)}><Plus /> Ajouter</Button></CardHeader>
            <CardContent className="space-y-3">
              {!contacts?.length && <p className="text-sm text-muted-foreground">Propriétaire, architecte, électricien…</p>}
              {contacts?.map((ct) => (
                <div key={ct.id} className="group flex items-start justify-between gap-2 rounded-md border p-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium">{ct.name} <span className="font-normal text-muted-foreground">· {CONTACT_ROLE_LABELS[ct.role]}</span></div>
                    {ct.company && <div className="text-muted-foreground">{ct.company}</div>}
                    <div className="text-muted-foreground">{[ct.phone, ct.email].filter(Boolean).join(' · ')}</div>
                  </div>
                  <div className="flex gap-0.5">
                    <Button size="icon" variant="ghost" className="size-7" onClick={() => setContact(ct)}><Pencil /></Button>
                    <Button size="icon" variant="ghost" className="size-7 text-muted-foreground hover:text-destructive" onClick={() => void removeContact(ct)}><Trash2 /></Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle className="text-base">Sites & installations ({clientSites.length})</CardTitle><Button size="sm" onClick={() => setNewSite(true)}><Plus /> Ajouter un site</Button></CardHeader>
            {!clientSites.length ? <CardContent><EmptyState icon={MapPin} title="Aucun site">Un client peut avoir plusieurs sites : « Villa Cocody », « Villa Assinie », « Bureaux Plateau »…<div className="mt-3"><Button size="sm" onClick={() => setNewSite(true)}><Plus /> Ajouter un site</Button></div></EmptyState></CardContent> : (
              <Table>
                <TableHeader><TableRow><TableHead>Site</TableHead><TableHead>Plateforme</TableHead><TableHead>Mise en service</TableHead><TableHead>Statut</TableHead></TableRow></TableHeader>
                <TableBody>
                  {clientSites.map((s) => (
                    <TableRow key={s.id} className="cursor-pointer" onClick={() => navigate(`/sites/${s.id}`)}>
                      <TableCell className="font-medium">{s.name}<div className="text-xs font-normal text-muted-foreground">{[s.address, s.city].filter(Boolean).join(' · ')}</div></TableCell>
                      <TableCell><PlatformDot color={PLATFORM_COLORS[s.platform]} label={PLATFORM_LABELS[s.platform]} /></TableCell>
                      <TableCell>{formatDate(s.commissioned_at)}</TableCell>
                      <TableCell><StatusBadge map={SITE_STATUS} value={s.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
          {can('billing.access') && (
            <Card className="overflow-hidden">
              <CardHeader><CardTitle className="text-base">Documents commerciaux</CardTitle></CardHeader>
              <Table>
                <TableHeader><TableRow><TableHead>Document</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Montant TTC</TableHead><TableHead>Statut</TableHead></TableRow></TableHeader>
                <TableBody>
                  {docs?.quotes.map((q) => (
                    <TableRow key={q.id}><TableCell><Link className="font-medium hover:underline" to={`/devis/${q.id}`}>{QUOTE_TYPE_LABELS[q.doc_type]} {q.number}</Link></TableCell><TableCell>{formatDate(q.issue_date)}</TableCell><TableCell className="text-right tabular-nums">{formatFCFA(q.total_ttc)}</TableCell><TableCell><StatusBadge map={QUOTE_STATUS} value={q.status} /></TableCell></TableRow>
                  ))}
                  {docs?.invoices.map((i) => (
                    <TableRow key={i.id}><TableCell><Link className="font-medium hover:underline" to={`/factures/${i.id}`}>Facture {i.number ?? '(brouillon)'}</Link></TableCell><TableCell>{formatDate(i.issue_date)}</TableCell><TableCell className="text-right tabular-nums">{formatFCFA(i.total_ttc)}</TableCell><TableCell>{i.status === 'emise' ? <StatusBadge map={PAYMENT_STATUS} value={i.payment_status} /> : <StatusBadge map={INVOICE_STATUS} value={i.status} />}</TableCell></TableRow>
                  ))}
                  {!docs?.quotes.length && !docs?.invoices.length && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">Aucun document.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </Card>
          )}
        </div>
      </div>
      <ClientDialog open={editing} client={c} onClose={() => setEditing(false)} />
      <ContactDialog clientId={id} contact={contact} onClose={() => setContact(undefined)} />
      <SiteDialog open={newSite} site={null} defaultClientId={id} onClose={() => setNewSite(false)} />
    </>
  )
}

function ContactDialog({ clientId, contact, onClose }: { clientId: string; contact: Contact | null | undefined; onClose(): void }) {
  const invalidate = useInvalidate()
  const [f, setF] = React.useState({ role: 'proprietaire' as ContactRole, name: '', company: '', phone: '', email: '', notes: '' })
  React.useEffect(() => {
    if (contact === undefined) return
    setF(contact ? { role: contact.role, name: contact.name, company: contact.company ?? '', phone: contact.phone ?? '', email: contact.email ?? '', notes: contact.notes ?? '' } : { role: 'proprietaire', name: '', company: '', phone: '', email: '', notes: '' })
  }, [contact])
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    try {
      const row = { client_id: clientId, role: f.role, name: f.name.trim(), company: nul(f.company), phone: nul(f.phone), email: nul(f.email), notes: nul(f.notes) }
      if (contact) unwrap(await sb.from('client_contacts').update(row).eq('id', contact.id))
      else unwrap(await sb.from('client_contacts').insert(row))
      await invalidate('contacts')
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  return (
    <Dialog open={contact !== undefined} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader><DialogTitle>{contact ? 'Modifier le contact' : 'Nouveau contact'}</DialogTitle></DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Rôle"><NativeSelect value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as ContactRole })}>{entries(CONTACT_ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
            <Field label="Nom *"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Société"><Input value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></Field>
            <Field label="Téléphone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="Email" className="sm:col-span-2"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Annuler</Button><Button type="submit">Enregistrer</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
