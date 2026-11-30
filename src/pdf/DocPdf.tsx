import { Document, Page, Text, View } from '@react-pdf/renderer'
import { amountInWordsFr, computeTotals, lineHT } from '@/lib/billing'
import { formatDate, formatFCFA } from '@/lib/format'
import { BORDER, DocHeader, Footer, GREEN, GREY, HighlightBox, InfoStrip, RED, SignatureBlock, pageNumberProps, SOFT, s } from '@/lib/pdf-theme'
import { PAYMENT_METHOD_LABELS, solutionsLabel } from '@/lib/labels'
import type { Client, Company, CreditNote, Installment, Invoice, Payment, Quote, QuoteType, SaleLine, Site } from '@/lib/types'
import { installmentAmounts } from '@/features/billing/installments'

type Kind = 'quote' | 'invoice' | 'credit'
const COLS = { label: '42%', pu: '17%', qty: '7%', disc: '16%', total: '18%' }

export function DocPdf(p: {
  kind: Kind
  docType: QuoteType
  company: Company
  client: Client
  site: Site | null
  doc: Quote | Invoice | CreditNote
  items: SaleLine[]
  installments: Installment[]
  logoSrc?: string
  stampSrc?: string | null
  payments?: Payment[]
  relatedNumber?: string | null
}) {
  const title = p.kind === 'quote' ? (p.docType === 'proforma' ? 'FACTURE PROFORMA' : 'DEVIS') : p.kind === 'invoice' ? 'FACTURE' : 'AVOIR'
  const totals = computeTotals(p.items)
  const gross = p.items.reduce((a, l) => a + Math.round(Number(l.quantity) * Number(l.unit_price_ht)), 0)
  const discount = gross - totals.ht
  const hasVat = totals.vat > 0
  const number = (p.doc as { number: string | null }).number
  const issue = p.kind === 'quote' ? (p.doc as Quote).issue_date : (p.doc as Invoice).issue_date
  const paid = p.payments?.reduce((a, x) => a + Number(x.amount), 0) ?? 0
  const credited = p.kind === 'invoice' ? Number((p.doc as Invoice).amount_credited) : 0
  const amounts = installmentAmounts(p.installments, totals.ttc)
  const docTitle = (p.doc as Quote).title

  return (
    <Document title={`${title} ${number ?? ''}`} author={p.company.name} language="fr">
      <Page size="A4" style={s.page}>
        <DocHeader logoSrc={p.logoSrc} title={title} number={number ?? 'BROUILLON'} />
        {docTitle && <Text style={[s.h1, { marginBottom: 8 }]}>{docTitle}</Text>}

        <HighlightBox>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{p.kind === 'credit' ? 'Avoir au profit de' : p.kind === 'invoice' ? 'Facturé à' : 'Destinataire'}</Text>
            <Text style={[s.bold, { fontSize: 10 }]}>{p.client.name}</Text>
            {p.client.address && <Text>{p.client.address}{p.client.city ? `, ${p.client.city}` : ''}</Text>}
            {p.client.phone && <Text style={s.bold}>Tél. {p.client.phone}</Text>}
            {p.client.email && <Text>{p.client.email}</Text>}
            {p.client.ncc && <Text style={s.bold}>NCC : {p.client.ncc}</Text>}
            {p.client.rccm && <Text>RCCM : {p.client.rccm}</Text>}
          </View>
          <View style={{ flex: 1 }}>
            {p.kind === 'quote' && (<><Text style={s.label}>Émis le · Valable jusqu’au</Text><Text style={s.bold}>{formatDate(issue)} — {formatDate((p.doc as Quote).valid_until)}</Text></>)}
            {p.kind === 'invoice' && (<><Text style={s.label}>Émise le · Échéance</Text><Text style={s.bold}>{formatDate(issue)} — {formatDate((p.doc as Invoice).due_date)}</Text></>)}
            {p.kind === 'credit' && (<>
              <Text style={s.label}>Date · Facture d’origine</Text><Text style={s.bold}>{formatDate(issue)} — {p.relatedNumber ?? '—'}</Text>
              <Text style={[s.label, { marginTop: 8 }]}>Motif</Text><Text>{(p.doc as CreditNote).reason}</Text>
            </>)}
          </View>
        </HighlightBox>

        {p.site && (
          <InfoStrip cells={[
            { label: 'Site / installation', value: p.site.name },
            { label: 'Adresse', value: [p.site.address, p.site.city].filter(Boolean).join(', ') || '—' },
            { label: (p.site.solutions?.length ?? 0) > 1 ? 'Solutions' : 'Solution', value: solutionsLabel(p.site) }
          ]} />
        )}

        <View style={[s.row, { backgroundColor: '#0B2530' }]}>
          <Text style={[s.th, { width: COLS.label }]}>Désignation</Text>
          <Text style={[s.th, { width: COLS.pu, textAlign: 'right' }]}>P.U. {hasVat ? 'HT' : 'TTC'}</Text>
          <Text style={[s.th, { width: COLS.qty, textAlign: 'center' }]}>Qté</Text>
          <Text style={[s.th, { width: COLS.disc, textAlign: 'right' }]}>Remise</Text>
          <Text style={[s.th, { width: COLS.total, textAlign: 'right' }]}>Total {hasVat ? 'HT' : 'TTC'}</Text>
        </View>
        {p.items.map((l, i) => {
          const lineGross = Math.round(Number(l.quantity) * Number(l.unit_price_ht))
          const lineDiscount = lineGross - lineHT(l)
          return (
            <View key={i} style={[s.row, { borderLeft: `0.75 solid ${BORDER}`, borderRight: `0.75 solid ${BORDER}` }, i % 2 ? { backgroundColor: '#fafafa' } : {}]} wrap={false}>
              <Text style={[s.td, s.bold, { width: COLS.label }]}>{l.label}</Text>
              <Text style={[s.td, { width: COLS.pu, textAlign: 'right' }]}>{formatFCFA(l.unit_price_ht)}</Text>
              <Text style={[s.td, { width: COLS.qty, textAlign: 'center' }]}>{Number(l.quantity)}</Text>
              <Text style={[s.td, { width: COLS.disc, textAlign: 'right', color: lineDiscount ? GREEN : GREY }]}>{lineDiscount ? `- ${formatFCFA(lineDiscount)}` : '—'}</Text>
              <Text style={[s.td, s.bold, { width: COLS.total, textAlign: 'right', backgroundColor: SOFT }]}>{formatFCFA(lineHT(l))}</Text>
            </View>
          )
        })}

        <View style={[s.between, { marginTop: 10, alignItems: 'flex-start' }]} wrap={false}>
          <View style={{ width: '44%' }}>
            {p.kind !== 'credit' && p.installments.length > 0 && (
              <View style={[s.box, { padding: 8 }]}>
                <Text style={s.label}>Échéancier de paiement</Text>
                {p.installments.map((t, i) => (
                  <View key={i} style={s.between}><Text>{t.label} ({Number(t.pct)} %)</Text><Text style={s.bold}>{formatFCFA(amounts[i])}</Text></View>
                ))}
              </View>
            )}
          </View>
          <View style={{ width: '52%' }}>
            {discount > 0 && (<><TotalLine label="Sous-total" value={formatFCFA(gross)} /><TotalLine label="Remise totale" value={`- ${formatFCFA(discount)}`} color={GREEN} /></>)}
            {hasVat && (<><TotalLine label="Total HT" value={formatFCFA(totals.ht)} /><TotalLine label="TVA" value={formatFCFA(totals.vat)} /></>)}
            <View style={[s.row, { marginTop: 4 }]}>
              <Text style={[s.bold, { flex: 1, textAlign: 'right', fontSize: 11, letterSpacing: 1, paddingVertical: 7, paddingRight: 10 }]}>{p.kind === 'invoice' ? 'NET À PAYER' : p.kind === 'credit' ? 'MONTANT DE L’AVOIR' : 'TOTAL TTC'}</Text>
              <Text style={[s.bold, { backgroundColor: RED, color: '#fff', fontSize: 11, paddingVertical: 7, paddingHorizontal: 12, minWidth: 120, textAlign: 'right' }]}>{formatFCFA(totals.ttc)}</Text>
            </View>
            {p.kind === 'invoice' && (credited > 0 || paid > 0) && (<>
              {credited > 0 && <TotalLine label="Avoirs" value={`- ${formatFCFA(credited)}`} />}
              {paid > 0 && <TotalLine label="Déjà réglé" value={formatFCFA(paid)} />}
              <TotalLine label="Reste à payer" value={formatFCFA(Math.max(0, totals.ttc - credited - paid))} bold />
            </>)}
          </View>
        </View>

        <Text style={[s.muted, { fontSize: 8, marginTop: 10 }]} wrap={false}>
          {p.kind === 'invoice' ? 'Arrêtée la présente facture' : p.kind === 'credit' ? 'Arrêté le présent avoir' : p.docType === 'proforma' ? 'Arrêtée la présente proforma' : 'Arrêté le présent devis'} à la somme de :{' '}
          <Text style={[s.bold, { color: '#111' }]}>{amountInWordsFr(totals.ttc)} TTC</Text>.
        </Text>

        <SignatureBlock
          company={p.company}
          date={issue ? new Date(issue) : new Date()}
          stampSrc={p.kind === 'quote' ? null : p.stampSrc}
          left={
            <View style={{ gap: 8 }}>
              {p.kind === 'invoice' && !!p.payments?.length && (
                <View>
                  <Text style={s.label}>Règlements reçus</Text>
                  {p.payments.map((x) => <Text key={x.id}>{formatDate(x.paid_at)} — {PAYMENT_METHOD_LABELS[x.method]}{x.reference ? ` (${x.reference})` : ''} : {formatFCFA(x.amount)}</Text>)}
                </View>
              )}
              {p.doc.notes && (<View><Text style={s.label}>Observations</Text><Text>{p.doc.notes}</Text></View>)}
              <Text style={[s.italic, s.muted, { fontSize: 7.5, textAlign: 'justify' }]}>
                {p.kind === 'quote' ? `Offre valable jusqu’au ${formatDate((p.doc as Quote).valid_until)}. ${p.company.quote_footer ?? ''} Pour accepter, merci de retourner ce document daté et signé avec la mention « Bon pour accord ».`
                  : p.kind === 'invoice' ? (p.company.invoice_footer ?? '') : 'Cet avoir vient en déduction de la facture d’origine.'}
                {p.kind !== 'credit' && p.company.bank_details ? ` Règlement par virement : ${p.company.bank_details}.` : ''}
              </Text>
              {p.kind === 'quote' && (
                <View style={[s.box, { minHeight: 60 }]}>
                  <Text style={s.label}>Bon pour accord — le client</Text>
                  <Text style={[s.muted, { fontSize: 8 }]}>Date, nom, signature et cachet</Text>
                </View>
              )}
            </View>
          }
        />
        <Text {...pageNumberProps()} />
        <Footer company={p.company} reference={`E-LIFE · ${number ?? 'BROUILLON'}`} />
      </Page>
    </Document>
  )
}

function TotalLine({ label, value, color, bold }: { label: string; value: string; color?: string; bold?: boolean }) {
  return (
    <View style={[s.between, { paddingVertical: 2.5 }]}>
      <Text style={[{ flex: 1, textAlign: 'right', paddingRight: 14, color: GREY }, bold ? s.bold : {}]}>{label}</Text>
      <Text style={[{ minWidth: 120, textAlign: 'right', color: color ?? '#111' }, s.bold]}>{value}</Text>
    </View>
  )
}
