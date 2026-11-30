import { describe, expect, it } from 'vitest'
import { amountInWordsFr, computeTotals, lineHT, remainingDue } from './billing'

const line = (unit_price_ht: number, quantity = 1, discount_pct = 0, vat_rate = 18) => ({
  unit_price_ht,
  quantity,
  discount_pct,
  vat_rate
})

describe('calculs de facturation (FCFA, TVA 18 %)', () => {
  it('calcule une ligne avec remise', () => {
    expect(lineHT(line(95000, 1, 10))).toBe(85500)
    expect(lineHT(line(25000, 2))).toBe(50000)
  })

  it('reproduit exactement le scénario testé côté base', () => {
    const t = computeTotals([line(85000), line(25000), line(25000), line(95000, 1, 10)])
    expect(t).toMatchObject({ ht: 220500, vat: 39690, ttc: 260190 })
  })

  it('arrondit la TVA ligne par ligne comme PostgreSQL', () => {
    // 3333 × 18 % = 599,94 → 600
    expect(computeTotals([line(3333)]).vat).toBe(600)
    // 2,5 → 3 (arrondi au-dessus, comme round(numeric))
    expect(computeTotals([line(25, 1, 0, 10)]).vat).toBe(3)
  })

  it('ventile la TVA par taux', () => {
    const t = computeTotals([line(10000), line(5000, 1, 0, 0)])
    expect(t.vatByRate).toEqual([
      { rate: 18, base: 10000, vat: 1800 },
      { rate: 0, base: 5000, vat: 0 }
    ])
  })

  it('reste à payer jamais négatif', () => {
    expect(remainingDue(260190, 100000)).toBe(160190)
    expect(remainingDue(1000, 5000)).toBe(0)
  })

  it('écrit les montants en lettres', () => {
    expect(amountInWordsFr(260190)).toBe('deux cent soixante mille cent quatre-vingt-dix francs CFA')
    expect(amountInWordsFr(1000)).toBe('mille francs CFA')
    expect(amountInWordsFr(71)).toBe('soixante et onze francs CFA')
    expect(amountInWordsFr(80)).toBe('quatre-vingts francs CFA')
    expect(amountInWordsFr(200000)).toBe('deux cent mille francs CFA')
    expect(amountInWordsFr(1500000)).toBe('un million cinq cent mille francs CFA')
  })
})
