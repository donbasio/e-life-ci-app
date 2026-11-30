import type { ReactNode } from 'react'
import { Image, StyleSheet, Text, View } from '@react-pdf/renderer'
/** Coordonnées société utilisées dans les PDF (ADAS Solutions CI ou Antidote Technologie) */
export interface PdfCompany {
  name: string
  address?: string | null
  city?: string | null
  rccm?: string | null
  ncc?: string | null
  tax_center?: string | null
  bank_details?: string | null
  phone?: string | null
  mobile?: string | null
  email?: string | null
  signature_city?: string | null
  manager_title?: string | null
  manager_name?: string | null
}

/** Charte E-LIFE Côte d'Ivoire : bleu pétrole, accent orange */
export const INK = '#0B2530'
export const RED = '#E86C35'
export const GREEN = '#15803d'
export const GREY = '#6b6b6b'
export const BORDER = '#d9d9d9'
export const SOFT = '#f2f2f2'

export const s = StyleSheet.create({
  page: { paddingTop: 30, paddingHorizontal: 40, paddingBottom: 84, fontSize: 9, fontFamily: 'Helvetica', color: INK, lineHeight: 1.35 },
  row: { flexDirection: 'row' },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  bold: { fontFamily: 'Helvetica-Bold' },
  italic: { fontFamily: 'Helvetica-Oblique' },
  muted: { color: GREY },
  /** Petit intitulé rouge en capitales espacées (« FACTURÉ À », « VÉHICULE »…) */
  label: { fontSize: 7, fontFamily: 'Helvetica-Bold', color: RED, letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 3 },
  h1: { fontSize: 15, fontFamily: 'Helvetica-Bold', lineHeight: 1.2 },
  box: { border: `0.75 solid ${BORDER}`, padding: 10 },
  th: { backgroundColor: INK, color: '#fff', fontFamily: 'Helvetica-Bold', fontSize: 7.5, paddingVertical: 6, paddingHorizontal: 6, textTransform: 'uppercase' },
  td: { paddingVertical: 5, paddingHorizontal: 6, borderBottom: `0.75 solid ${BORDER}` }
})

/** En-tête : logo à gauche, étiquette noire du document et numéro rouge à droite, filet rouge. */
export function DocHeader({ logoSrc, title, number, fallbackName = "E-LIFE CÔTE D'IVOIRE" }: { logoSrc?: string; title: string; number?: string; fallbackName?: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={[s.between, { alignItems: 'center', paddingBottom: 10 }]}>
        {logoSrc ? <Image src={logoSrc} style={{ width: 150 }} /> : <Text style={s.h1}>{fallbackName}</Text>}
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ backgroundColor: INK, color: '#fff', fontFamily: 'Helvetica-Bold', fontSize: 9.5, letterSpacing: 2.5, paddingVertical: 5, paddingHorizontal: 18 }}>
            {title}
          </Text>
          {number && <Text style={{ color: RED, fontFamily: 'Helvetica-Bold', fontSize: 10.5, marginTop: 6 }}>N° {number}</Text>}
        </View>
      </View>
      <View style={{ height: 2, backgroundColor: RED }} />
    </View>
  )
}

/** Bloc gris avec liseré rouge (destinataire / dates) */
export function HighlightBox({ children }: { children: ReactNode }) {
  return (
    <View style={[s.row, { backgroundColor: SOFT, marginBottom: 10 }]} wrap={false}>
      <View style={{ width: 4, backgroundColor: RED }} />
      <View style={[s.row, { flex: 1, padding: 10, gap: 16 }]}>{children}</View>
    </View>
  )
}

/** Bandeau de cellules encadrées : VÉHICULE | N° VIN | … */
export function InfoStrip({ cells }: { cells: { label: string; value: string }[] }) {
  return (
    <View style={[s.row, { border: `0.75 solid ${BORDER}`, marginBottom: 12 }]} wrap={false}>
      {cells.map((c, i) => (
        <View key={c.label} style={{ flex: 1, paddingVertical: 6, paddingHorizontal: 6, alignItems: 'center', borderLeft: i ? `0.75 solid ${BORDER}` : undefined }}>
          <Text style={s.label}>{c.label}</Text>
          <Text style={[s.bold, { textAlign: 'center' }]}>{c.value}</Text>
        </View>
      ))}
    </View>
  )
}

/** « Fait à Abidjan, le jj / mm / aaaa — Le Gérant, Touré Abbas », cachet sous la signature */
export function SignatureBlock({
  company,
  date,
  stampSrc,
  left
}: {
  company: PdfCompany
  date: Date
  stampSrc?: string | null
  left?: ReactNode
}) {
  const d = `${String(date.getDate()).padStart(2, '0')} / ${String(date.getMonth() + 1).padStart(2, '0')} / ${date.getFullYear()}`
  return (
    <View style={[s.between, { marginTop: 12, alignItems: 'flex-start' }]} wrap={false}>
      <View style={{ width: '54%' }}>{left}</View>
      <View style={{ width: '40%', alignItems: 'flex-end' }}>
        <Text>Fait à {company.signature_city || company.city || 'Abidjan'}, le {d}</Text>
        <Text style={[s.bold, { marginTop: 12, textDecoration: 'underline' }]}>{company.manager_title || 'Le Gérant'}</Text>
        {company.manager_name && <Text style={s.bold}>{company.manager_name}</Text>}
        {stampSrc && <Image src={stampSrc} style={{ width: 165, marginTop: 6 }} />}
      </View>
    </View>
  )
}

/** Pied de page administratif (repris de la facture ADAS-CI.FACT.002), sur chaque page */
export function Footer({ company, reference }: { company: PdfCompany; reference?: string }) {
  const line1 = [
    [company.city, company.address].filter(Boolean).join(' – '),
    company.rccm && `RCCM N°${company.rccm}`,
    company.ncc && `CC N° : ${company.ncc}`,
    company.tax_center
  ].filter(Boolean).join(' – ')
  const line3 = [
    company.phone && `Tél : ${company.phone}`,
    company.mobile && `Mobile : ${company.mobile}`,
    company.email && `Email : ${company.email}`
  ].filter(Boolean).join(' // ')

  return (
    <View style={{ position: 'absolute', bottom: 22, left: 40, right: 40, borderTop: `0.75 solid ${RED}`, paddingTop: 6 }} fixed>
      <Text style={{ textAlign: 'center', fontSize: 7.5, fontFamily: 'Helvetica-Bold' }}>{company.name}</Text>
      <Text style={{ textAlign: 'center', fontSize: 7, color: GREY }}>{line1}</Text>
      {company.bank_details && <Text style={{ textAlign: 'center', fontSize: 7, color: GREY }}>{company.bank_details}</Text>}
      {line3 && <Text style={{ textAlign: 'center', fontSize: 7, color: GREY }}>{line3}</Text>}
      <Text style={{ textAlign: 'center', fontSize: 7, color: RED, fontFamily: 'Helvetica-Bold', marginTop: 1 }}>{reference ?? ''}</Text>
    </View>
  )
}

/**
 * Numéro de page — à placer DIRECTEMENT dans <Page> : un Text avec render()
 * imbriqué dans un bloc fixe (ou un fragment) n'est pas rendu par @react-pdf.
 */
export function pageNumberProps() {
  return {
    fixed: true as const,
    style: { position: 'absolute' as const, bottom: 22, right: 40, fontSize: 7, color: GREY },
    render: ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) =>
      totalPages > 1 ? `Page ${pageNumber} / ${totalPages}` : ''
  }
}
