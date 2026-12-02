import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { sb, unwrap } from './supabase'
import { useAuth } from './auth'
import type { Intervention, InterventionMaterial, InterventionNote } from './types'

export function useInterventions(siteId?: string) {
  return useQuery({
    queryKey: ['interventions', siteId ?? 'toutes'],
    queryFn: async () => {
      let q = sb.from('interventions').select('*').order('planned_start', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false })
      if (siteId) q = q.eq('site_id', siteId)
      return unwrap<Intervention[]>(await q)
    }
  })
}

export function useIntervention(id: string) {
  return useQuery({
    queryKey: ['intervention', id],
    queryFn: async () => unwrap<Intervention>(await sb.from('interventions').select('*').eq('id', id).single())
  })
}

/** Matériel : d'une intervention, ou de toutes (vue « Matériel à préparer ») */
export function useMaterials(interventionId?: string) {
  return useQuery({
    queryKey: ['materials', interventionId ?? 'tous'],
    queryFn: async () => {
      let q = sb.from('intervention_materials').select('*').order('position').order('created_at')
      if (interventionId) q = q.eq('intervention_id', interventionId)
      return unwrap<InterventionMaterial[]>(await q)
    }
  })
}

export function useNotes(interventionId: string) {
  return useQuery({
    queryKey: ['notes', interventionId],
    queryFn: async () => unwrap<InterventionNote[]>(await sb.from('intervention_notes').select('*')
      .eq('intervention_id', interventionId).order('created_at', { ascending: false }))
  })
}

/** Mises à jour instantanées entre collègues (montage unique dans la mise en page) */
export function useInterventionsRealtime() {
  const { session } = useAuth()
  const qc = useQueryClient()
  React.useEffect(() => {
    if (!session) return
    const inv = (keys: string[]) => keys.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }))
    const channel = sb.channel('interventions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'interventions' }, () => inv(['interventions', 'intervention']))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'intervention_materials' }, () => inv(['materials']))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'intervention_notes' }, () => inv(['notes']))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inspection_items' }, () => inv(['inspection-items']))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inspection_reports' }, () => inv(['inspection-report']))
      .subscribe()
    return () => { void sb.removeChannel(channel) }
  }, [session, qc])
}
