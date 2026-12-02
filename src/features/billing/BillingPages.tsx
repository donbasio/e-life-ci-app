import * as React from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Ban, CheckCircle2, FileDown, FileMinus2, FilePlus2, FileText, HandCoins, Loader2, Plus, Receipt, Save, Trash2 } from 'lucide-react'
import { computeTotals } from '@/lib/billing'
import { formatDate, formatFCFA } from '@/lib/format'
import { exportPdf } from '@/lib/pdf-export'
import { rpc, sb, unwrap } from '@/lib/supabase'
import { fetchStampForPdf, nameOf, useCatalog, useClients, useCompany, useInvalidate, useSites } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { syncLines } from '@/lib/lines'
import { CREDIT_STATUS, entries, INVOICE_STATUS, PAYMENT_METHOD_LABELS, PAYMENT_STATUS, QUOTE_STATUS, QUOTE_TYPE_LABELS } from '@/lib/labels'
import type { CreditNote, CreditStatus, Installment, Invoice, InvoiceStatus, Payment, PaymentMethod, Quote, QuoteStatus, QuoteType, SaleLine } from '@/lib/types'
import { EmptyState, PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { StatusBadge } from '@/components/StatusBadge'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { FilterBar } from '@/components/ui-kit'
import { LinesEditor } from './LinesEditor'
import { installmentAmounts, installmentProgress } from './installments'

export type DocKind = 'quote' | 'invoice' | 'credit'
const CFG = {
  quote: { table: 'quotes', items: 'quote_items', fk: 'quote_id', path: '/devis', list: 'Proformas & devis' },
  invoice: { table: 'invoices', items: 'invoice_items', fk: 'invoice_id', path: '/factures', list: 'Factures' },
  credit: { table: 'credit_notes', items: 'credit_note_items', fk: 'credit_note_id', path: '/avoirs', list: 'Avoirs' }
} as const

// ============================================================================ Listes
export function QuotesPage() {
  const { data: clients } = useClients()
  const [status, setStatus] = React.useState<QuoteStatus | 'tous'>('tous')
  const { data, isLoading } = useQuery({
    queryKey: ['quotes', status],
    queryFn: async () => {
      let q = sb.from('quotes').select('*').order('created_at', { ascending: false })
      if (status !== 'tous') q = q.eq('status', status)
      return unwrap<Quote[]>(await q)
    }
  })
  return (
    <>
      <PageHeader title="Proformas & Devis" description="Proforma / devis → facture → avoir, en un clic." actions={<>
        <Button variant="outline" asChild><Link to="/devis/nouveau?type=proforma"><FilePlus2 /> Proforma</Link></Button>
        <Button asChild><Link to="/devis/nouveau"><FilePlus2 /> Nouveau devis</Link></Button>
      </>} />
      <div className="mb-4"><FilterBar<QuoteStatus | 'tous'> value={status} onChange={setStatus} options={[['tous', 'Tous'], ...entries(QUOTE_STATUS).map(([k, m]) => [k, m.label] as [QuoteStatus, string])]} /></div>
      <Card className="overflow-hidden">
        {!isLoading && !data?.length ? <div className="p-6"><EmptyState icon={FileText} title="Aucun devis" /></div> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>N°</TableHead><TableHead>Date</TableHead><TableHead>Client</TableHead><TableHead>Objet</TableHead><TableHead className="text-right">Total TTC</TableHead><TableHead>Statut</TableHead></TableRow></TableHeader>
              <TableBody>
                {data?.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell><Link className="font-medium hover:underline" to={`/devis/${d.id}`}>{d.number}</Link><div className="text-xs text-muted-foreground">{QUOTE_TYPE_LABELS[d.doc_type]}</div></TableCell>
                    <TableCell>{formatDate(d.issue_date)}</TableCell>
                    <TableCell>{nameOf(clients, d.client_id)}</TableCell>
                    <TableCell className="max-w-xs truncate text-muted-foreground">{d.title ?? '—'}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatFCFA(d.total_ttc)}</TableCell>
                    <TableCell><StatusBadge map={QUOTE_STATUS} value={d.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </>
  )
}

export function InvoicesPage() {
  const [params] = useSearchParams()
  const { data: clients } = useClients()
  const [filter, setFilter] = React.useState<InvoiceStatus | 'impayees' | 'tous'>(() => (params.get('filtre') as 'impayees' | null) ?? 'tous')
  const { data, isLoading } = useQuery({
    queryKey: ['invoices', filter],
    queryFn: async () => {
      let q = sb.from('invoices').select('*').order('created_at', { ascending: false })
      if (filter === 'impayees') q = q.eq('status', 'emise').neq('payment_status', 'paye')
      else if (filter !== 'tous') q = q.eq('status', filter)
      return unwrap<Invoice[]>(await q)
    }
  })
  const due = data?.filter((i) => i.status === 'emise').reduce((a, i) => a + Number(i.total_ttc) - Number(i.amount_credited) - Number(i.amount_paid), 0) ?? 0
  const today = new Date().toISOString().slice(0, 10)
  return (
    <>
      <PageHeader title="Factures" description={<>Reste dû sur la sélection : <span className="font-medium text-foreground">{formatFCFA(due)}</span></>} actions={<Button variant="outline" asChild><Link to="/factures/nouvelle"><Receipt /> Facture directe</Link></Button>} />
      <div className="mb-4"><FilterBar<InvoiceStatus | 'impayees' | 'tous'> value={filter} onChange={setFilter} options={[['tous', 'Toutes'], ['impayees', 'Impayées / partielles'], ['brouillon', 'Brouillons'], ['emise', 'Émises'], ['annulee', 'Annulées']]} /></div>
      <Card className="overflow-hidden">
        {!isLoading && !data?.length ? <div className="p-6"><EmptyState icon={Receipt} title="Aucune facture" /></div> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>N°</TableHead><TableHead>Émise le</TableHead><TableHead>Client</TableHead><TableHead>Échéance</TableHead><TableHead className="text-right">Total TTC</TableHead><TableHead className="text-right">Reste dû</TableHead><TableHead>Statut</TableHead></TableRow></TableHeader>
              <TableBody>
                {data?.map((i) => {
                  const rest = Number(i.total_ttc) - Number(i.amount_credited) - Number(i.amount_paid)
                  return (
                    <TableRow key={i.id}>
                      <TableCell><Link className="font-medium hover:underline" to={`/factures/${i.id}`}>{i.number ?? 'Brouillon'}</Link></TableCell>
                      <TableCell>{formatDate(i.issue_date)}</TableCell>
                      <TableCell>{nameOf(clients, i.client_id)}</TableCell>
                      <TableCell className={i.status === 'emise' && i.payment_status !== 'paye' && i.due_date && i.due_date < today ? 'font-medium text-red-700' : 'text-muted-foreground'}>{formatDate(i.due_date)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatFCFA(i.total_ttc)}</TableCell>
                      <TableCell className="text-right tabular-nums">{i.status === 'emise' ? formatFCFA(Math.max(rest, 0)) : '—'}</TableCell>
                      <TableCell>{i.status === 'emise' ? <StatusBadge map={PAYMENT_STATUS} value={i.payment_status} /> : <StatusBadge map={INVOICE_STATUS} value={i.status} />}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </>
  )
}

export function CreditNotesPage() {
  const { data: clients } = useClients()
  const [status, setStatus] = React.useState<CreditStatus | 'tous'>('tous')
  const { data, isLoading } = useQuery({
    queryKey: ['credit_notes', status],
    queryFn: async () => {
      let q = sb.from('credit_notes').select('*').order('created_at', { ascending: false })
      if (status !== 'tous') q = q.eq('status', status)
      return unwrap<CreditNote[]>(await q)
    }
  })
  return (
    <>
      <PageHeader title="Avoirs" description="Établis depuis une facture émise ; émission réservée au Co-Gérant." />
      <div className="mb-4"><FilterBar<CreditStatus | 'tous'> value={status} onChange={setStatus} options={[['tous', 'Tous'], ['brouillon', 'Brouillons'], ['emis', 'Émis'], ['annule', 'Annulés']]} /></div>
      <Card className="overflow-hidden">
        {!isLoading && !data?.length ? <div className="p-6"><EmptyState icon={FileMinus2} title="Aucun avoir">Ouvrez une facture émise puis « Établir un avoir ».</EmptyState></div> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>N°</TableHead><TableHead>Date</TableHead><TableHead>Client</TableHead><TableHead>Motif</TableHead><TableHead className="text-right">Montant TTC</TableHead><TableHead>Statut</TableHead></TableRow></TableHeader>
              <TableBody>
                {data?.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell><Link className="font-medium hover:underline" to={`/avoirs/${c.id}`}>{c.number ?? 'Brouillon'}</Link></TableCell>
                    <TableCell>{formatDate(c.issue_date ?? c.created_at)}</TableCell>
                    <TableCell>{nameOf(clients, c.client_id)}</TableCell>
                    <TableCell className="max-w-xs truncate text-muted-foreground">{c.reason || '—'}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatFCFA(c.total_ttc)}</TableCell>
                    <TableCell><StatusBadge map={CREDIT_STATUS} value={c.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </>
  )
}

// ============================================================================ Document
type AnyDoc = (Quote | Invoice | CreditNote) & { status: string }

export function DocPage({ kind }: { kind: DocKind }) {
  const cfg = CFG[kind]
  const params = useParams()
  const [search] = useSearchParams()
  const id = params.id ?? 'nouveau'
  const isNew = id === 'nouveau' || id === 'nouvelle'
  const navigate = useNavigate()
  const invalidate = useInvalidate()
  const { can } = useAuth()
  const { data: clients } = useClients()
  const { data: sites } = useSites()
  const { data: catalog } = useCatalog(true)
  const { data: company } = useCompany()
  const [head, setHead] = React.useState({
    doc_type: (search.get('type') === 'proforma' ? 'proforma' : 'devis') as QuoteType,
    client_id: search.get('client') ?? '', site_id: search.get('site') ?? '', title: '',
    issue_date: new Date().toISOString().slice(0, 10), valid_until: '', due_date: '', notes: '', reason: ''
  })
  const [lines, setLines] = React.useState<SaleLine[]>([])
  const [terms, setTerms] = React.useState<Installment[]>([])
  const [busy, setBusy] = React.useState(false)
  const [payOpen, setPayOpen] = React.useState(false)
  const [cancelOpen, setCancelOpen] = React.useState(false)

  React.useEffect(() => {
    if (isNew && kind !== 'credit' && company && !terms.length) setTerms(company.default_installments.map((t, i) => ({ position: i + 1, label: t.label, pct: t.pct })))
  }, [isNew, kind, company, terms.length])

  const { data } = useQuery({
    queryKey: ['doc', kind, id],
    enabled: !isNew,
    queryFn: async () => {
      const doc = unwrap<AnyDoc>(await sb.from(cfg.table).select('*').eq('id', id).single())
      const items = unwrap<SaleLine[]>(await sb.from(cfg.items).select('*').eq(cfg.fk, id).order('position'))
      const inst = kind === 'credit' ? [] : unwrap<Installment[]>(await sb.from('installments').select('*').eq(kind === 'quote' ? 'quote_id' : 'invoice_id', id).order('position'))
      const payments = kind === 'invoice' ? unwrap<Payment[]>(await sb.from('payments').select('*').eq('invoice_id', id).order('paid_at')) : []
      const credits = kind === 'invoice' ? unwrap<CreditNote[]>(await sb.from('credit_notes').select('*').eq('invoice_id', id)) : []
      const invoice = kind === 'credit' ? unwrap<Invoice>(await sb.from('invoices').select('*').eq('id', (doc as CreditNote).invoice_id).single()) : null
      const quoteInvoice = kind === 'quote' ? unwrap<Invoice[]>(await sb.from('invoices').select('id, number, status').eq('quote_id', id).neq('status', 'annulee')) : []
      return { doc, items, inst, payments, credits, invoice, quoteInvoice }
    }
  })
  React.useEffect(() => {
    if (!data) return
    const d = data.doc as Quote & Invoice & CreditNote
    setHead({ doc_type: d.doc_type ?? 'devis', client_id: d.client_id, site_id: d.site_id ?? '', title: d.title ?? '', issue_date: d.issue_date ?? '', valid_until: d.valid_until ?? '', due_date: d.due_date ?? '', notes: d.notes ?? '', reason: d.reason ?? '' })
    setLines(data.items)
    setTerms(data.inst)
  }, [data])

  const doc = data?.doc
  const status = doc?.status
  const editable = can('billing.access') && (isNew || (kind === 'quote' ? status !== 'converti' : status === 'brouillon'))
  const totals = computeTotals(lines)
  const number = (doc as { number?: string | null } | undefined)?.number
  const termsSum = terms.reduce((a, t) => a + Number(t.pct), 0)
  const title = kind === 'quote' ? QUOTE_TYPE_LABELS[head.doc_type] : kind === 'invoice' ? 'Facture' : 'Avoir'
  const clientSites = sites?.filter((s) => s.client_id === head.client_id)

  async function save(): Promise<string | null> {
    if (!head.client_id) { toast.error('Choisissez le client.'); return null }
    if (!lines.length || lines.some((l) => !l.label.trim() || !(Number(l.quantity) > 0) || !(Number(l.unit_price_ht) > 0))) { toast.error('Complétez les lignes (désignation, quantité et prix).'); return null }
    if (kind !== 'credit' && terms.length && Math.round(termsSum) !== 100) { toast.error(`L’échéancier doit totaliser 100 % (actuellement ${termsSum} %).`); return null }
    const row: Record<string, unknown> = { notes: head.notes || null }
    if (kind !== 'credit') Object.assign(row, { client_id: head.client_id, site_id: head.site_id || null, title: head.title || null })
    if (kind === 'quote') Object.assign(row, { issue_date: head.issue_date, valid_until: head.valid_until || null, ...(isNew ? { doc_type: head.doc_type } : {}) })
    if (kind === 'invoice') row.due_date = head.due_date || null
    if (kind === 'credit') row.reason = head.reason
    let did = id
    if (isNew) did = unwrap<{ id: string }>(await sb.from(cfg.table).insert(row).select('id').single()).id
    else unwrap(await sb.from(cfg.table).update(row).eq('id', id))
    await syncLines(cfg.items, cfg.fk, did, lines, (l, position) => ({
      catalog_id: l.catalog_id, label: l.label.trim(), quantity: l.quantity, unit_price_ht: l.unit_price_ht, discount_pct: l.discount_pct, vat_rate: l.vat_rate, position
    }))
    if (kind !== 'credit') {
      const fk = kind === 'quote' ? 'quote_id' : 'invoice_id'
      // À la création d'un devis, le serveur a posé l'échéancier par défaut : on le remplace par celui saisi
      if (isNew && kind === 'quote') unwrap(await sb.from('installments').delete().eq('quote_id', did))
      await syncLines('installments', fk, did, isNew ? terms.map((t): Installment => ({ ...t, id: undefined })) : terms, (t, position) => ({ label: t.label, pct: t.pct, position }))
    }
    await invalidate('doc', 'quotes', 'invoices', 'credit_notes', 'kpis')
    return did
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true)
    try { await fn() } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const onSave = () => run(async () => {
    const did = await save()
    if (!did) return
    toast.success('Document enregistré')
    if (isNew) navigate(`${cfg.path}/${did}`, { replace: true })
  })
  const setStatus = (s: string, extra: Record<string, unknown> = {}, msg = 'Statut mis à jour') => run(async () => {
    if (editable && !(await save())) return
    unwrap(await sb.from(cfg.table).update({ status: s, ...extra }).eq('id', id))
    toast.success(msg)
    await invalidate('doc', 'quotes', 'invoices', 'credit_notes', 'kpis')
  })
  const flow = (fn: string, arg: string, to: string, msg: string) => run(async () => {
    if (editable && !(await save())) return
    const newId = await rpc<string>(fn, { [arg]: id })
    toast.success(msg)
    await invalidate('doc', 'quotes', 'invoices', 'credit_notes')
    navigate(`${to}/${newId}`)
  })
  const remove = () => run(async () => {
    if (!confirm('Supprimer ce document ?')) return
    unwrap(await sb.from(cfg.table).delete().eq('id', id))
    await invalidate('quotes', 'invoices', 'credit_notes')
    navigate(cfg.path, { replace: true })
  })
  const pdf = () => run(async () => {
    if (!doc || !company) return
    const client = clients?.find((c) => c.id === doc.client_id)
    if (!client) return
    const site = sites?.find((s) => s.id === (doc as Quote).site_id)
    await exportPdf(async () => {
      const [{ DocPdf }, { pdfLogo }, stamp] = await Promise.all([
        import('@/pdf/DocPdf'), import('@/lib/pdf-logo'),
        kind !== 'quote' && status !== 'brouillon' ? fetchStampForPdf() : Promise.resolve(null)
      ])
      return <DocPdf kind={kind} docType={head.doc_type} company={company} client={client} site={site ?? null} doc={doc} items={lines} installments={terms}
        logoSrc={pdfLogo} stampSrc={stamp} payments={data?.payments} relatedNumber={kind === 'credit' ? data?.invoice?.number : undefined} />
    }, `${number ?? `${title}-brouillon`}.pdf`)
  })

  const rest = kind === 'invoice' && doc ? Number(doc.total_ttc) - Number((doc as Invoice).amount_credited) - Number((doc as Invoice).amount_paid) : 0
  const progress = kind === 'invoice' && doc ? installmentProgress(terms, Number(doc.total_ttc) - Number((doc as Invoice).amount_credited), data?.payments ?? []) : null
  const amounts = installmentAmounts(terms, totals.ttc)

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2"><Link to={cfg.path}><ArrowLeft /> {cfg.list}</Link></Button>
      <PageHeader
        title={isNew ? (kind === 'invoice' ? 'Nouvelle facture directe' : `Nouveau ${head.doc_type === 'proforma' ? 'proforma' : 'devis'}`) : `${title} ${number ?? '(brouillon)'}`}
        description={!doc ? null : kind === 'quote' ? <StatusBadge map={QUOTE_STATUS} value={status as QuoteStatus} />
          : kind === 'invoice' ? <span className="inline-flex gap-2"><StatusBadge map={INVOICE_STATUS} value={status as InvoiceStatus} />{status === 'emise' && <StatusBadge map={PAYMENT_STATUS} value={(doc as Invoice).payment_status} />}</span>
          : <StatusBadge map={CREDIT_STATUS} value={status as CreditStatus} />}
        actions={<>
          {!isNew && <Button variant="outline" onClick={pdf} disabled={busy}><FileDown /> PDF</Button>}
          {editable && <Button variant="outline" onClick={onSave} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />} Enregistrer</Button>}
          {kind === 'quote' && !isNew && status !== 'converti' && !['refuse', 'expire'].includes(status ?? '') && (
            <Button onClick={() => flow('quote_to_invoice', 'p_quote_id', '/factures', 'Facture brouillon créée (lignes et échéancier repris)')} disabled={busy}><Receipt /> Facturer</Button>
          )}
          {kind === 'invoice' && status === 'brouillon' && (
            <Button variant="brand" onClick={() => confirm('Émettre la facture ? Elle reçoit un numéro définitif et ne sera plus modifiable.') && setStatus('emise', {}, 'Facture émise')} disabled={busy}><CheckCircle2 /> Émettre la facture</Button>
          )}
          {kind === 'invoice' && status === 'emise' && (<>
            {rest > 0 && <Button onClick={() => setPayOpen(true)}><HandCoins /> Règlement</Button>}
            <Button variant="outline" onClick={() => flow('invoice_to_credit_note', 'p_invoice_id', '/avoirs', 'Avoir brouillon créé : ajustez les lignes puis faites-le émettre par le Co-Gérant.')} disabled={busy}><FileMinus2 /> Établir un avoir</Button>
          </>)}
          {kind === 'credit' && status === 'brouillon' && can('billing.override') && (
            <Button variant="brand" onClick={() => confirm('Émettre l’avoir ? Il devient définitif.') && setStatus('emis', {}, 'Avoir émis')} disabled={busy}><CheckCircle2 /> Émettre l’avoir</Button>
          )}
        </>}
      />
      {kind === 'credit' && status === 'brouillon' && !can('billing.override') && <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">Brouillon d’avoir : l’émission est réservée au Co-Gérant.</p>}

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardContent className="grid gap-4 pt-6 sm:grid-cols-2 lg:grid-cols-4">
              {kind === 'quote' && isNew && (
                <Field label="Type de document">
                  <NativeSelect value={head.doc_type} onChange={(e) => setHead({ ...head, doc_type: e.target.value as QuoteType })}>
                    <option value="devis">Devis (DEV-)</option><option value="proforma">Proforma (PRF-)</option>
                  </NativeSelect>
                </Field>
              )}
              <Field label="Client *" className={kind === 'quote' && isNew ? '' : 'sm:col-span-2'}>
                <NativeSelect value={head.client_id} disabled={!editable || kind === 'credit'} onChange={(e) => setHead({ ...head, client_id: e.target.value, site_id: '' })}>
                  <option value="">Choisir…</option>
                  {clients?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </NativeSelect>
              </Field>
              {kind !== 'credit' && (
                <Field label="Site / installation" className="sm:col-span-2">
                  <NativeSelect value={head.site_id} disabled={!editable || !head.client_id} onChange={(e) => setHead({ ...head, site_id: e.target.value })}>
                    <option value="">—</option>
                    {clientSites?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </NativeSelect>
                </Field>
              )}
              {kind !== 'credit' && <Field label="Objet" className="sm:col-span-2 lg:col-span-4"><Input disabled={!editable} value={head.title} onChange={(e) => setHead({ ...head, title: e.target.value })} placeholder="Domotique Loxone — Villa Cocody" /></Field>}
              {kind === 'quote' && (<>
                <Field label="Date"><Input type="date" disabled={!editable} value={head.issue_date} onChange={(e) => setHead({ ...head, issue_date: e.target.value })} /></Field>
                <Field label="Valable jusqu’au" hint={isNew ? `Par défaut : ${company?.quote_validity_days ?? 30} jours` : undefined}><Input type="date" disabled={!editable} value={head.valid_until} onChange={(e) => setHead({ ...head, valid_until: e.target.value })} /></Field>
              </>)}
              {kind === 'invoice' && (<>
                <Field label="Émise le"><Input disabled value={(doc as Invoice | undefined)?.issue_date ? formatDate((doc as Invoice).issue_date) : 'À l’émission'} /></Field>
                <Field label="Échéance"><Input type="date" disabled={!editable} value={head.due_date} onChange={(e) => setHead({ ...head, due_date: e.target.value })} /></Field>
              </>)}
              {kind === 'credit' && <Field label="Motif de l’avoir *" className="sm:col-span-2"><Input disabled={!editable} value={head.reason} onChange={(e) => setHead({ ...head, reason: e.target.value })} /></Field>}
              <Field label="Observations (imprimées)" className="sm:col-span-2 lg:col-span-4"><Textarea rows={2} disabled={!editable} value={head.notes} onChange={(e) => setHead({ ...head, notes: e.target.value })} /></Field>
            </CardContent>
          </Card>
          <Card><CardContent className="pt-6"><LinesEditor lines={lines} onChange={setLines} readOnly={!editable} catalog={catalog} vat={Number(company?.default_vat_rate ?? 0)} /></CardContent></Card>
        </div>

        <div className="space-y-6">
          {kind !== 'credit' && (
            <Card>
              <CardHeader><CardTitle className="text-base">Échéancier d’Acomptes</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {terms.map((t, i) => (
                  <div key={t.id ?? i} className="flex items-center gap-2">
                    {editable ? (<>
                      <Input className="h-8 flex-1" value={t.label} onChange={(e) => setTerms(terms.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                      <Input className="h-8 w-16 text-right" type="number" min={1} max={100} value={t.pct} onChange={(e) => setTerms(terms.map((x, j) => (j === i ? { ...x, pct: Number(e.target.value) } : x)))} />
                      <span>%</span>
                      <Button size="icon" variant="ghost" className="size-7" onClick={() => setTerms(terms.filter((_, j) => j !== i))}><Trash2 /></Button>
                    </>) : (
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className={progress?.[i]?.done ? 'text-muted-foreground line-through' : ''}>{t.label} <span className="text-muted-foreground">({Number(t.pct)} %)</span></span>
                        <span className="tabular-nums">{formatFCFA(amounts[i])}</span>
                      </div>
                    )}
                  </div>
                ))}
                {editable && (
                  <div className="flex items-center justify-between pt-1">
                    <Button size="sm" variant="outline" onClick={() => setTerms([...terms, { position: terms.length + 1, label: 'Échéance', pct: Math.max(0, 100 - termsSum) }])}><Plus /> Échéance</Button>
                    <span className={Math.round(termsSum) === 100 ? 'text-lime-700' : 'text-red-700'}>Total {termsSum} %</span>
                  </div>
                )}
                {!terms.length && <p className="text-muted-foreground">Paiement en une fois.</p>}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader><CardTitle className="text-base">Récapitulatif</CardTitle></CardHeader>
            <CardContent className="space-y-1.5 text-sm">
              <div className="flex justify-between font-semibold"><span>Total TTC</span><span className="tabular-nums">{formatFCFA(totals.ttc)}</span></div>
              {kind === 'invoice' && doc && status === 'emise' && (<>
                {Number((doc as Invoice).amount_credited) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Avoirs</span><span className="tabular-nums">− {formatFCFA((doc as Invoice).amount_credited)}</span></div>}
                <div className="flex justify-between"><span className="text-muted-foreground">Réglé</span><span className="tabular-nums">{formatFCFA((doc as Invoice).amount_paid)}</span></div>
                <div className="flex justify-between border-t pt-2 font-semibold"><span>Reste à payer</span><span className={`tabular-nums ${rest > 0 ? 'text-red-700' : 'text-lime-700'}`}>{formatFCFA(Math.max(rest, 0))}</span></div>
              </>)}
              {kind === 'credit' && data?.invoice && <div className="flex justify-between"><span className="text-muted-foreground">Facture d’origine</span><Link className="font-medium hover:underline" to={`/factures/${data.invoice.id}`}>{data.invoice.number}</Link></div>}
              {kind === 'quote' && !!data?.quoteInvoice.length && <div className="flex justify-between"><span className="text-muted-foreground">Facture</span><Link className="font-medium hover:underline" to={`/factures/${data.quoteInvoice[0].id}`}>{data.quoteInvoice[0].number ?? 'Brouillon'}</Link></div>}
              {kind === 'invoice' && (doc as Invoice | undefined)?.quote_id && <div className="flex justify-between"><span className="text-muted-foreground">Devis d’origine</span><Link className="font-medium hover:underline" to={`/devis/${(doc as Invoice).quote_id}`}>Ouvrir</Link></div>}
            </CardContent>
          </Card>
          {kind === 'quote' && !isNew && editable && (
            <Card>
              <CardHeader><CardTitle className="text-base">Statut</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-2 gap-2">
                {(['brouillon', 'envoye', 'accepte', 'refuse', 'expire'] as QuoteStatus[]).map((s) => (
                  <Button key={s} size="sm" variant={status === s ? 'default' : 'outline'} disabled={busy || status === s} onClick={() => setStatus(s)}>{QUOTE_STATUS[s].label}</Button>
                ))}
              </CardContent>
            </Card>
          )}
          {kind === 'invoice' && status === 'emise' && <PaymentsCard payments={data?.payments ?? []} terms={terms} />}
          {kind === 'invoice' && !!data?.credits.length && (
            <Card>
              <CardHeader><CardTitle className="text-base">Avoirs</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {data.credits.map((c) => <div key={c.id} className="flex items-center justify-between gap-2"><Link className="font-medium hover:underline" to={`/avoirs/${c.id}`}>{c.number ?? 'Brouillon'}</Link><span className="tabular-nums">{formatFCFA(c.total_ttc)}</span><StatusBadge map={CREDIT_STATUS} value={c.status} /></div>)}
              </CardContent>
            </Card>
          )}
          {!isNew && (
            <Card>
              <CardHeader><CardTitle className="text-base">Actions</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {((kind === 'quote' && ['brouillon', 'refuse', 'expire'].includes(status ?? '')) || (kind !== 'quote' && status === 'brouillon')) && <Button variant="outline" className="w-full text-destructive" onClick={remove} disabled={busy}><Trash2 /> Supprimer</Button>}
                {kind === 'invoice' && status === 'emise' && can('billing.override') && <Button variant="outline" className="w-full" onClick={() => setCancelOpen(true)} disabled={busy}><Ban /> Annuler la facture</Button>}
                {kind === 'credit' && status === 'brouillon' && <Button variant="outline" className="w-full" onClick={() => setStatus('annule', {}, 'Avoir abandonné')} disabled={busy}><Ban /> Abandonner l’avoir</Button>}
                <Button variant="ghost" className="w-full" asChild><Link to={`/clients/${doc?.client_id}`}>Fiche client</Link></Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      {kind === 'invoice' && doc && <PaymentDialog open={payOpen} onClose={() => setPayOpen(false)} invoiceId={doc.id} rest={Math.max(rest, 0)} terms={terms} progress={progress} />}
      <CancelDialog open={cancelOpen} onClose={() => setCancelOpen(false)} onConfirm={(reason) => { setCancelOpen(false); setStatus('annulee', { cancel_reason: reason }, 'Facture annulée') }} />
    </>
  )
}

function PaymentsCard({ payments, terms }: { payments: Payment[]; terms: Installment[] }) {
  const { can } = useAuth()
  const invalidate = useInvalidate()
  async function remove(p: Payment) {
    if (!confirm(`Supprimer le règlement de ${formatFCFA(p.amount)} ?`)) return
    try {
      unwrap(await sb.from('payments').delete().eq('id', p.id))
      await invalidate('doc', 'invoices', 'kpis')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Règlements</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {!payments.length && <p className="text-muted-foreground">Aucun règlement.</p>}
        {payments.map((p) => (
          <div key={p.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="font-medium tabular-nums">{formatFCFA(p.amount)}</div>
              <div className="text-xs text-muted-foreground">{formatDate(p.paid_at)} · {PAYMENT_METHOD_LABELS[p.method]}{p.reference ? ` · ${p.reference}` : ''}{p.installment_id ? ` · ${terms.find((t) => t.id === p.installment_id)?.label ?? ''}` : ''}</div>
            </div>
            {can('billing.override') && <Button size="icon" variant="ghost" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => void remove(p)}><Trash2 /></Button>}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function PaymentDialog({ open, onClose, invoiceId, rest, terms, progress }: { open: boolean; onClose(): void; invoiceId: string; rest: number; terms: Installment[]; progress: { amount: number; covered: number; done: boolean }[] | null }) {
  const invalidate = useInvalidate()
  const nextIdx = progress ? progress.findIndex((p) => !p.done) : -1
  const [f, setF] = React.useState({ amount: rest, method: 'virement' as PaymentMethod, paid_at: new Date().toISOString().slice(0, 10), reference: '', installment_id: '' })
  React.useEffect(() => {
    if (!open) return
    const t = nextIdx >= 0 ? terms[nextIdx] : undefined
    const amount = t && progress ? Math.min(rest, progress[nextIdx].amount - progress[nextIdx].covered) : rest
    setF((x) => ({ ...x, amount, installment_id: t?.id ?? '' }))
  }, [open, rest, nextIdx, terms, progress])
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    try {
      unwrap(await sb.from('payments').insert({ invoice_id: invoiceId, amount: f.amount, method: f.method, paid_at: f.paid_at, reference: f.reference || null, installment_id: f.installment_id || null }))
      toast.success('Règlement enregistré')
      await invalidate('doc', 'invoices', 'kpis')
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader><DialogTitle>Enregistrer un Règlement</DialogTitle><DialogDescription>Reste à payer : {formatFCFA(rest)}.</DialogDescription></DialogHeader>
          {!!terms.length && (
            <Field label="Échéance concernée">
              <NativeSelect value={f.installment_id} onChange={(e) => setF({ ...f, installment_id: e.target.value })}>
                <option value="">—</option>
                {terms.map((t, i) => <option key={t.id} value={t.id}>{t.label} ({Number(t.pct)} %){progress?.[i]?.done ? ' — réglée' : ''}</option>)}
              </NativeSelect>
            </Field>
          )}
          <Field label="Montant (FCFA)"><Input type="number" min={1} max={rest} required value={f.amount} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Mode"><NativeSelect value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as PaymentMethod })}>{entries(PAYMENT_METHOD_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
            <Field label="Date"><Input type="date" required value={f.paid_at} onChange={(e) => setF({ ...f, paid_at: e.target.value })} /></Field>
          </div>
          <Field label="Référence" hint="N° de chèque, transaction Mobile Money, virement…"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Annuler</Button><Button type="submit"><Plus /> Enregistrer</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CancelDialog({ open, onClose, onConfirm }: { open: boolean; onClose(): void; onConfirm(reason: string): void }) {
  const [reason, setReason] = React.useState('')
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Annuler la Facture</DialogTitle><DialogDescription>Possible uniquement sans règlement ni avoir. Sinon, établissez un avoir.</DialogDescription></DialogHeader>
        <Field label="Motif *"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <DialogFooter><Button variant="outline" onClick={onClose}>Retour</Button><Button variant="destructive" disabled={!reason.trim()} onClick={() => onConfirm(reason.trim())}>Annuler la facture</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
