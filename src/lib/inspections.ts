import { useQuery } from '@tanstack/react-query'
import { sb, unwrap } from './supabase'
import { INSPECTION_CATEGORY_LABELS } from './labels'
import type { InspectionItem, InspectionReport } from './types'

export function useInspectionItems(interventionId: string) {
  return useQuery({
    queryKey: ['inspection-items', interventionId],
    queryFn: async () => unwrap<InspectionItem[]>(await sb.from('inspection_items').select('*').eq('intervention_id', interventionId).order('created_at'))
  })
}

export function useInspectionReport(interventionId: string) {
  return useQuery({
    queryKey: ['inspection-report', interventionId],
    queryFn: async () => unwrap<InspectionReport | null>(await sb.from('inspection_reports').select('*').eq('intervention_id', interventionId).maybeSingle())
  })
}

/** Désignation lisible : « Disjoncteur différentiel 2P 40 A 30 mA type A » */
export function itemLabel(i: Pick<InspectionItem, 'category' | 'poles' | 'rating_a' | 'sensitivity_ma' | 'curve' | 'diff_type' | 'spec'>): string {
  const base: Record<string, string> = {
    disjoncteur: 'Disjoncteur', differentiel: 'Différentiel', dpn: 'Disjoncteur DPN', interrupteur: 'Interrupteur',
    prise: 'Prise', alim_camera: 'Alimentation caméra Wi-Fi', cablage: 'Câblage', tableau: 'Tableau électrique',
    cable_reseau: 'Câble réseau', prise_rj45: 'Prise RJ45', camera: 'Caméra', switch: 'Switch', point_acces: 'Point d’accès Wi-Fi',
    nvr: 'Enregistreur (NVR)', baie: 'Baie de brassage', autre: ''
  }
  const parts = [base[i.category] ?? INSPECTION_CATEGORY_LABELS[i.category]]
  if (i.poles && i.category !== 'dpn') parts.push(i.poles)
  if (i.rating_a) parts.push(`${i.rating_a} A`)
  if (i.curve) parts.push(`courbe ${i.curve}`)
  if (i.sensitivity_ma) parts.push(`${i.sensitivity_ma} mA`)
  if (i.diff_type) parts.push(`type ${i.diff_type}`)
  if (i.spec) parts.push(i.spec)
  return parts.filter(Boolean).join(' ').trim() || 'Élément'
}

/** Tous les relevés visibles (bureau : tous ; électricien : les siens) — bandeaux d'accueil */
export function useAllInspectionReports(enabled = true) {
  return useQuery({
    queryKey: ['inspection-report', 'tous'],
    enabled,
    queryFn: async () => unwrap<InspectionReport[]>(await sb.from('inspection_reports').select('*')),
    refetchInterval: 60_000
  })
}
