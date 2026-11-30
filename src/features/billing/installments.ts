import type { Installment, Payment } from '@/lib/types'

/** Montant de chaque échéance : pourcentage du total TTC, la dernière absorbe l'arrondi */
export function installmentAmounts(items: Installment[], total: number): number[] {
  let acc = 0
  return items.map((it, i) => {
    if (i === items.length - 1) return Math.max(0, Math.round(total) - acc)
    const a = Math.round((Number(it.pct) / 100) * total)
    acc += a
    return a
  })
}

/** Échéances couvertes, dans l'ordre, par le cumul des règlements */
export function installmentProgress(items: Installment[], total: number, payments: Pick<Payment, 'amount'>[]) {
  const amounts = installmentAmounts(items, total)
  let paid = payments.reduce((a, p) => a + Number(p.amount), 0)
  return amounts.map((amount) => {
    const covered = Math.min(paid, amount)
    paid -= covered
    return { amount, covered, done: covered >= amount && amount > 0 }
  })
}
