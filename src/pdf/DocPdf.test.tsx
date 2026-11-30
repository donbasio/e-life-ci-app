import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { renderToBuffer } from '@react-pdf/renderer'
import { DocPdf } from './DocPdf'
import type { Client, Company, Invoice, Quote, SaleLine, Site } from '@/lib/types'

const company: Company = {
  id: 1, name: "E-LIFE CÔTE D'IVOIRE", legal_form: 'SARL au capital de 1 000 000 F CFA', address: 'Treichville Avenue 14 Rue 14 barrée, 16 BP 63 Abidjan 16',
  city: 'Abidjan', phone: '+225 07 89 01 02 00', mobile: null, email: 'abbas.toure@e-life.ci', website: 'www.e-life.ci', ncc: '2302935M',
  rccm: 'CI-ABJ-03-2023-B12-02486', tax_center: 'Impôts de Treichville I', tax_regime: 'TEE', bank_details: 'Bridge Bank CI131 01002 100000258126 07',
  manager_name: 'Touré Abbas', manager_title: 'Le Co-Gérant', signature_city: 'Abidjan', default_vat_rate: 0, quote_validity_days: 30, payment_terms_days: 0,
  default_installments: [], invoice_footer: 'Merci pour votre confiance.', quote_footer: 'Partenaire officiel Loxone (Silver Partner).'
}
const client: Client = { id: 'c', type: 'entreprise', name: 'SCI Les Palmiers', ncc: 'CI-778899Z', rccm: null, phone: '+225 07 00 00 00', email: null, address: 'Cocody Riviera 3', city: 'Abidjan', notes: null, created_at: '' }
const site: Site = { id: 's', client_id: 'c', name: 'Villa Cocody', address: 'Riviera 3', city: 'Abidjan', installation_type: 'residentiel', platform: 'loxone', solutions: ['loxone', 'wifi'], status: 'chantier', commissioned_at: null, maintenance_until: null, notes: null, created_at: '' }
const items: SaleLine[] = [
  { catalog_id: null, position: 1, label: 'Miniserver Loxone Gen. 2', quantity: 1, unit_price_ht: 450000, discount_pct: 0, vat_rate: 0 },
  { catalog_id: null, position: 2, label: 'Tree Extension Loxone', quantity: 2, unit_price_ht: 180000, discount_pct: 10, vat_rate: 0 },
  { catalog_id: null, position: 3, label: 'Programmation et paramétrage', quantity: 3, unit_price_ht: 150000, discount_pct: 0, vat_rate: 0 }
]
const terms = [{ position: 1, label: 'Acompte à la commande', pct: 50 }, { position: 2, label: 'À la livraison du matériel', pct: 30 }, { position: 3, label: 'À la mise en service', pct: 20 }]
const logoSrc = fileURLToPath(new URL('../assets/logo-elife-pdf.png', import.meta.url))
const base = { id: 'd', client_id: 'c', notes: null, total_ht: 1224000, total_vat: 0, total_ttc: 1224000, created_at: '', site_id: 's', title: 'Domotique Loxone — Villa Cocody' }

describe('PDF E-LIFE', () => {
  it('devis et facture avec échéancier', async () => {
    const quote: Quote = { ...base, doc_type: 'devis', number: 'DEV-2026-0001', status: 'envoye', issue_date: '2026-11-30', valid_until: '2026-12-30' }
    const invoice: Invoice = { ...base, number: 'FAC-2026-0001', quote_id: null, status: 'emise', issue_date: '2026-11-30', due_date: '2026-11-30', amount_credited: 0, amount_paid: 612000, payment_status: 'partiel', cancel_reason: null }
    const q = await renderToBuffer(<DocPdf kind="quote" docType="devis" company={company} client={client} site={site} doc={quote} items={items} installments={terms} logoSrc={logoSrc} />)
    const f = await renderToBuffer(<DocPdf kind="invoice" docType="devis" company={company} client={client} site={site} doc={invoice} items={items} installments={terms} logoSrc={logoSrc}
      payments={[{ id: 'p', invoice_id: 'd', installment_id: null, amount: 612000, method: 'virement', paid_at: '2026-11-30', reference: 'VIR-001', notes: null }]} />)
    expect(q.subarray(0, 4).toString()).toBe('%PDF')
    expect(f.subarray(0, 4).toString()).toBe('%PDF')
    if (process.env.PDF_OUT) {
      mkdirSync(process.env.PDF_OUT, { recursive: true })
      writeFileSync(`${process.env.PDF_OUT}/devis.pdf`, q)
      writeFileSync(`${process.env.PDF_OUT}/facture.pdf`, f)
    }
  })
})
