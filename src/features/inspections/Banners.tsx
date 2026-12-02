import { Link } from 'react-router-dom'
import { formatDistanceToNowStrict, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { AlertTriangle, BellRing, ChevronRight, ClipboardCheck, Wrench, Zap } from 'lucide-react'
import { nameOf, useClients, useProfiles, useSites } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useInterventions } from '@/lib/interventions'
import { useAllInspectionReports } from '@/lib/inspections'
import { formatDate } from '@/lib/format'
import { INSPECTION_OVERALL, INTERVENTION_TYPE_LABELS } from '@/lib/labels'
import type { Intervention } from '@/lib/types'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'

const ago = (iso: string | null | undefined) => iso ? `il y a ${formatDistanceToNowStrict(parseISO(iso), { locale: fr })}` : ''

/** Relevés envoyés par l'électricien et en attente de validation (calcul partagé avec le menu) */
export function usePendingValidations() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const { data: reports } = useAllInspectionReports(isAdmin)
  return isAdmin ? (reports ?? []).filter((r) => r.submitted_at && !r.validated_at) : []
}

/** Grand bandeau du Co-Gérant : « Inspection terminée — validation en attente » */
export function PendingValidationBanner() {
  const pending = usePendingValidations()
  const { data: list } = useInterventions()
  const { data: sites } = useSites()
  const { data: clients } = useClients()
  const { data: profiles } = useProfiles()
  if (!pending.length) return null
  return (
    <div className="mb-6 overflow-hidden rounded-2xl border-2 border-[#E86C35] bg-gradient-to-r from-[#fff4ee] to-white shadow-sm">
      <div className="flex items-center gap-3 bg-[#E86C35] px-5 py-3 text-white">
        <BellRing className="size-6 animate-pulse" />
        <div>
          <div className="text-lg font-semibold">{pending.length > 1 ? `${pending.length} relevés à valider` : 'Relevé à valider'}</div>
          <div className="text-sm text-white/85">Un prestataire a terminé son relevé : validation en attente</div>
        </div>
      </div>
      <ul className="divide-y">
        {pending.map((r) => {
          const i = list?.find((x) => x.id === r.intervention_id)
          const site = sites?.find((s) => s.id === i?.site_id)
          return (
            <li key={r.intervention_id} className="flex flex-wrap items-center gap-3 px-5 py-4">
              <ClipboardCheck className="size-6 shrink-0 text-[#E86C35]" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{nameOf(profiles, r.submitted_by)} a terminé « {i?.title ?? '…'} »</div>
                <div className="text-sm text-muted-foreground">{site?.name} · {nameOf(clients, site?.client_id)} · envoyé {ago(r.submitted_at)}</div>
              </div>
              {r.overall && <StatusBadge map={INSPECTION_OVERALL} value={r.overall} />}
              <Button asChild variant="brand"><Link to={`/interventions/${r.intervention_id}`}>Examiner et valider <ChevronRight /></Link></Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Grands bandeaux de l'électricien : nouvelles demandes et corrections demandées */
export function FieldBanners() {
  const { data: list } = useInterventions()
  const { data: reports } = useAllInspectionReports()
  const { data: sites } = useSites()
  const reportOf = (i: Intervention) => reports?.find((r) => r.intervention_id === i.id)
  const corrections = (list ?? []).filter((i) => { const r = reportOf(i); return r && !r.submitted_at && r.correction_note && i.status !== 'termine' })
  const fresh = (list ?? []).filter((i) => ['a_planifier', 'planifie'].includes(i.status) && !reportOf(i)?.correction_note && !reportOf(i)?.submitted_at)
  const works = (list ?? []).filter((i) => ['a_planifier', 'planifie', 'en_cours', 'en_attente'].includes(i.status) && reportOf(i)?.validated_at)
  if (!corrections.length && !fresh.length && !works.length) return null
  const row = (i: Intervention, extra?: string) => {
    const site = sites?.find((s) => s.id === i.site_id)
    return (
      <li key={i.id}>
        <Link to={`/mes-interventions/${i.id}`} className="flex items-center gap-3 px-5 py-4 transition hover:bg-black/[0.03]">
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{i.title} <span className="text-xs font-normal text-muted-foreground">· {INTERVENTION_TYPE_LABELS[i.type]}</span></div>
            <div className="text-sm text-muted-foreground">{site?.name}{site?.address && ` · ${site.address}`} · {i.planned_start ? formatDate(i.planned_start, 'EEEE d MMMM') : 'date à confirmer'}</div>
            {extra && <div className="mt-1 whitespace-pre-wrap text-sm font-medium text-amber-900">« {extra} »</div>}
          </div>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
        </Link>
      </li>
    )
  }
  return (
    <div className="mb-6 space-y-4">
      {!!corrections.length && (
        <div className="overflow-hidden rounded-2xl border-2 border-amber-400 bg-amber-50 shadow-sm">
          <div className="flex items-center gap-3 bg-amber-400 px-5 py-3 text-amber-950">
            <AlertTriangle className="size-6" />
            <div className="text-lg font-semibold">{corrections.length > 1 ? `${corrections.length} relevés à corriger` : 'Correction demandée par le bureau'}</div>
          </div>
          <ul className="divide-y divide-amber-200">{corrections.map((i) => row(i, reportOf(i)?.correction_note ?? undefined))}</ul>
        </div>
      )}
      {!!works.length && (
        <div className="overflow-hidden rounded-2xl border-2 border-emerald-500 bg-white shadow-sm">
          <div className="flex items-center gap-3 bg-emerald-600 px-5 py-3 text-white">
            <Wrench className="size-6" />
            <div>
              <div className="text-lg font-semibold">{works.length > 1 ? `${works.length} relevés validés : travaux à réaliser` : 'Relevé validé : travaux à réaliser'}</div>
              <div className="text-sm text-white/85">Le Co-Gérant a validé votre relevé. Le matériel prévu est indiqué dans l’intervention.</div>
            </div>
          </div>
          <ul className="divide-y">{works.map((i) => row(i))}</ul>
        </div>
      )}
      {!!fresh.length && (
        <div className="overflow-hidden rounded-2xl border-2 border-[#E86C35] bg-white shadow-sm">
          <div className="flex items-center gap-3 bg-[#E86C35] px-5 py-3 text-white">
            <Zap className="size-6 animate-pulse" />
            <div>
              <div className="text-lg font-semibold">{fresh.length > 1 ? `${fresh.length} nouvelles demandes d’intervention` : 'Nouvelle demande d’intervention'}</div>
              <div className="text-sm text-white/85">Le bureau vous a attribué {fresh.length > 1 ? 'ces interventions' : 'cette intervention'}</div>
            </div>
          </div>
          <ul className="divide-y">{fresh.map((i) => row(i))}</ul>
        </div>
      )}
    </div>
  )
}
