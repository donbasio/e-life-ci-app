import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { formatDistanceToNowStrict, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { sb, unwrap } from './supabase'
import { useAuth } from './auth'
import type { LiveState, LiveStatus, MonitorSystem, SiteEvent, SiteMonitor } from './types'

/** Adresse de réception des signaux (Edge Function « site-signal ») */
export const SIGNAL_URL = `${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/site-signal`

export const LIVE_META: Record<LiveState, { label: string; dot: string; text: string; ring: string }> = {
  en_ligne: { label: 'En Ligne', dot: 'bg-[#69BE28]', text: 'text-[#3d7a14]', ring: 'ring-[#69BE28]/30' },
  alerte: { label: 'En Alerte', dot: 'bg-[#E86C35]', text: 'text-[#c2531f]', ring: 'ring-[#E86C35]/30' },
  hors_ligne: { label: 'Hors Ligne', dot: 'bg-red-600', text: 'text-red-700', ring: 'ring-red-600/30' },
  inconnu: { label: 'En Attente du 1er Signal', dot: 'bg-slate-400', text: 'text-slate-600', ring: 'ring-slate-400/30' }
}

export const ago = (iso: string | null | undefined) =>
  iso ? `il y a ${formatDistanceToNowStrict(parseISO(iso), { locale: fr })}` : 'jamais'

export function useLiveStatuses() {
  const { can } = useAuth()
  return useQuery({
    queryKey: ['live-status'],
    enabled: can('supervision.access'),
    queryFn: async () => unwrap<LiveStatus[]>(await sb.from('site_live_status').select('*')),
    refetchInterval: 60_000
  })
}

export function useMonitors() {
  const { can } = useAuth()
  return useQuery({
    queryKey: ['monitors'],
    enabled: can('supervision.access'),
    queryFn: async () => unwrap<SiteMonitor[]>(await sb.from('site_monitors')
      .select('id, site_id, system, label, enabled, token_hint, heartbeat_minutes, offline_after_minutes, created_at, token_rotated_at').order('system'))
  })
}

export function useSiteEvents(siteId?: string, limit = 60) {
  const { can } = useAuth()
  return useQuery({
    queryKey: ['site-events', siteId ?? 'tous', limit],
    enabled: can('supervision.access'),
    queryFn: async () => {
      let q = sb.from('site_events').select('*').order('occurred_at', { ascending: false }).limit(limit)
      if (siteId) q = q.eq('site_id', siteId)
      return unwrap<SiteEvent[]>(await q)
    }
  })
}

/**
 * Abonnement temps réel (Supabase Realtime) : état des sites et événements.
 * Monté une seule fois dans la mise en page ; les écrans se mettent à jour d'eux-mêmes
 * et une alarme critique s'affiche en notification, où que l'on soit dans l'application.
 */
export function useSupervisionRealtime(siteName: (id: string) => string) {
  const { can, session } = useAuth()
  const qc = useQueryClient()
  const allowed = can('supervision.access')
  const nameRef = React.useRef(siteName)
  nameRef.current = siteName
  React.useEffect(() => {
    if (!allowed || !session) return
    const channel = sb.channel('supervision')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_live_status' }, () => {
        void qc.invalidateQueries({ queryKey: ['live-status'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_events' }, (payload) => {
        void qc.invalidateQueries({ queryKey: ['site-events'] })
        const ev = payload.new as SiteEvent | undefined
        if (payload.eventType === 'INSERT' && ev?.severity === 'critique') {
          toast.error(`${nameRef.current(ev.site_id)} : ${ev.title}`, { description: 'Supervision E-LIFE', duration: 15_000 })
        }
      })
      .subscribe()
    return () => { void sb.removeChannel(channel) }
  }, [allowed, session, qc])
}

export const SYSTEM_LABELS: Record<MonitorSystem, string> = {
  home_assistant: 'Home Assistant', loxone: 'Miniserver Loxone', tuya: 'Passerelle Tuya', autre: 'Autre Système'
}
export const systemName = (m: Pick<SiteMonitor, 'system' | 'label'>) => m.label?.trim() || SYSTEM_LABELS[m.system]

/** État global d'un site = le plus défavorable de ses systèmes */
export function worstState(states: LiveState[]): LiveState {
  if (states.includes('hors_ligne')) return 'hors_ligne'
  if (states.includes('alerte')) return 'alerte'
  if (states.includes('inconnu')) return 'inconnu'
  return states.length ? 'en_ligne' : 'inconnu'
}

/** Durée écoulée lisible : « 25 min », « 3 h 16 », « 2 j 4 h » */
export function elapsed(iso: string | null | undefined): string {
  if (!iso) return '—'
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 1) return 'moins d’1 min'
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} h ${String(min % 60).padStart(2, '0')}`
  const d = Math.floor(h / 24)
  return `${d} j ${h % 24} h`
}

export const STATE_SINCE_LABEL: Record<LiveState, string> = {
  en_ligne: 'En Ligne depuis', hors_ligne: 'Hors Ligne depuis', alerte: 'En Alerte depuis', inconnu: 'En Attente depuis'
}

/** « 18:02 (3 h 16) » aujourd'hui, sinon « 30/11 à 18:02 (1 j 3 h) » */
export function sinceValue(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  const hhmm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const when = today ? hhmm : `${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} à ${hhmm}`
  return `${when} (${elapsed(iso)})`
}
