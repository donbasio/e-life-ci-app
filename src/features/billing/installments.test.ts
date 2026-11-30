import { describe, expect, it } from 'vitest'
import { installmentAmounts, installmentProgress } from './installments'

const terms = [
  { position: 1, label: 'Commande', pct: 50 },
  { position: 2, label: 'Livraison', pct: 30 },
  { position: 3, label: 'Mise en service', pct: 20 }
]

describe('échéancier d’acomptes', () => {
  it('répartit 50 / 30 / 20 et absorbe l’arrondi sur la dernière échéance', () => {
    expect(installmentAmounts(terms, 900_000)).toEqual([450_000, 270_000, 180_000])
    const a = installmentAmounts(terms, 1_000_001)
    expect(a.reduce((x, y) => x + y, 0)).toBe(1_000_001)
  })
  it('affecte les règlements dans l’ordre des échéances', () => {
    const p = installmentProgress(terms, 900_000, [{ amount: 450_000 }, { amount: 100_000 }])
    expect(p.map((x) => x.done)).toEqual([true, false, false])
    expect(p[1].covered).toBe(100_000)
  })
})
