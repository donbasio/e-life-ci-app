import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

/**
 * Montant en FCFA : « 260 190 FCFA ».
 * Les espaces insécables fines d'Intl sont remplacées par des espaces simples
 * (compatibles avec les polices standard des PDF).
 */
export function formatFCFA(amount: number | null | undefined, withUnit = true): string {
  const n = nf.format(Math.round(Number(amount ?? 0))).replace(/[  ]/g, ' ')
  return withUnit ? `${n} FCFA` : n
}

export function formatDate(value: string | Date | null | undefined, pattern = 'dd/MM/yyyy'): string {
  if (!value) return '—'
  const d = typeof value === 'string' ? parseISO(value) : value
  return format(d, pattern, { locale: fr })
}

export const formatDateTime = (v: string | Date | null | undefined) => formatDate(v, "dd/MM/yyyy 'à' HH:mm")

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return '—'
  const units = ['o', 'Ko', 'Mo', 'Go']
  let i = 0
  let n = bytes
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

/** Normalise une immatriculation : majuscules, espaces → tirets */
export const normalizePlate = (plate: string) => plate.trim().toUpperCase().replace(/\s+/g, '-')
