import type { SaleLine as DocumentLine } from '@/lib/types'

/** E-LIFE Côte d'Ivoire facture en TTC (TVA à 0 par défaut) */
export const DEFAULT_VAT_RATE = 0

/**
 * Calculs HT / TVA / TTC en FCFA — miroir exact de la logique SQL
 * (colonne générée line_ht + triggers tg_recompute_*_totals) :
 *   line_ht = round(qté × PU HT × (1 − remise%))
 *   TVA     = Σ round(line_ht × taux / 100)
 *   TTC     = HT + TVA
 * Le serveur reste la source de vérité ; ce calcul sert à l'aperçu en direct.
 */
export function lineHT(line: Pick<DocumentLine, 'quantity' | 'unit_price_ht' | 'discount_pct'>): number {
  const q = Number(line.quantity) || 0
  const pu = Number(line.unit_price_ht) || 0
  const d = Math.min(Math.max(Number(line.discount_pct) || 0, 0), 100)
  return roundHalfAwayFromZero(q * pu * (1 - d / 100))
}

export function lineVAT(line: Pick<DocumentLine, 'quantity' | 'unit_price_ht' | 'discount_pct' | 'vat_rate'>): number {
  return roundHalfAwayFromZero((lineHT(line) * (Number(line.vat_rate) || 0)) / 100)
}

export interface Totals {
  ht: number
  vat: number
  ttc: number
  /** Ventilation de la TVA par taux (utile si un jour certains services sont exonérés) */
  vatByRate: { rate: number; base: number; vat: number }[]
}

export function computeTotals(lines: Pick<DocumentLine, 'quantity' | 'unit_price_ht' | 'discount_pct' | 'vat_rate'>[]): Totals {
  const byRate = new Map<number, { base: number; vat: number }>()
  let ht = 0
  let vat = 0
  for (const l of lines) {
    const base = lineHT(l)
    const v = lineVAT(l)
    ht += base
    vat += v
    const rate = Number(l.vat_rate) || 0
    const acc = byRate.get(rate) ?? { base: 0, vat: 0 }
    acc.base += base
    acc.vat += v
    byRate.set(rate, acc)
  }
  return {
    ht,
    vat,
    ttc: ht + vat,
    vatByRate: [...byRate.entries()].sort(([a], [b]) => b - a).map(([rate, v]) => ({ rate, ...v }))
  }
}

/** Arrondi identique à round() de PostgreSQL sur numeric (0,5 → au-dessus) */
function roundHalfAwayFromZero(n: number): number {
  return Math.sign(n) * Math.round(Math.abs(n) + Number.EPSILON)
}

export function remainingDue(totalTtc: number, paid: number): number {
  return Math.max(0, Math.round(totalTtc) - Math.round(paid))
}

/** Montant en toutes lettres (mention usuelle sur les factures en FCFA) */
export function amountInWordsFr(n: number): string {
  n = Math.round(n)
  if (n === 0) return 'zéro franc CFA'
  const units = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze',
    'treize', 'quatorze', 'quinze', 'seize']
  const tens = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt']

  const below100 = (x: number): string => {
    if (x < 17) return units[x]
    if (x < 20) return 'dix-' + units[x - 10]
    const t = Math.floor(x / 10)
    let u = x % 10
    if (t === 7 || t === 9) u += 10
    let word = tens[t]
    if (u === 0) return t === 8 ? 'quatre-vingts' : word
    if ((u === 1 || u === 11) && t !== 8 && t !== 9) word += ' et ' + (u === 1 ? 'un' : 'onze')
    else word += '-' + below100(u)
    return word
  }
  const below1000 = (x: number): string => {
    const h = Math.floor(x / 100)
    const r = x % 100
    let s = ''
    if (h > 0) s = h === 1 ? 'cent' : units[h] + ' cent' + (r === 0 ? 's' : '')
    if (r > 0) s += (s ? ' ' : '') + below100(r)
    return s
  }

  const parts: string[] = []
  const billions = Math.floor(n / 1e9)
  const millions = Math.floor((n % 1e9) / 1e6)
  const thousands = Math.floor((n % 1e6) / 1e3)
  const rest = n % 1e3
  if (billions) parts.push(below1000(billions) + (billions > 1 ? ' milliards' : ' milliard'))
  if (millions) parts.push(below1000(millions) + (millions > 1 ? ' millions' : ' million'))
  if (thousands) parts.push(thousands === 1 ? 'mille' : below1000(thousands).replace(/cents$/, 'cent') + ' mille')
  if (rest) parts.push(below1000(rest))
  return parts.join(' ') + ' francs CFA'
}
