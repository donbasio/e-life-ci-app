import * as React from 'react'
import { toast } from 'sonner'
import { AlertTriangle, Camera, CheckCircle2, ClipboardCheck, Hourglass, ImageOff, Loader2, Minus, Pencil, Plus, Send, Trash2, Undo2, Zap } from 'lucide-react'
import { formatDateTime, formatFCFA } from '@/lib/format'
import { rpc, sb, unwrap } from '@/lib/supabase'
import { nameOf, useInvalidate, useProfiles } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { toPhotoDataUrl } from '@/lib/image'
import { itemLabel, useInspectionItems, useInspectionReport } from '@/lib/inspections'
import {
  ELECTRIC_CATEGORIES, entries, INSPECTION_ACTION_LABELS, NETWORK_CATEGORIES, INSPECTION_CATEGORY_LABELS, INSPECTION_OVERALL, INSPECTION_URGENCY
} from '@/lib/labels'
import type { InspectionAction, InspectionCategory, InspectionItem, InspectionOverall, InspectionUrgency, Intervention } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { StatusBadge } from '@/components/StatusBadge'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

// Choix proposés par type d'appareillage (le terrain va vite : on clique plutôt que de taper)
const OPTIONS: Partial<Record<InspectionCategory, { poles?: string[]; ratings?: number[]; curves?: boolean; sensitivities?: number[]; types?: string[]; specs?: string[] }>> = {
  disjoncteur: { poles: ['1P+N', '2P', '3P', '3P+N', '4P'], ratings: [2, 6, 10, 16, 20, 25, 32, 40, 50, 63], curves: true },
  differentiel: { poles: ['2P', '4P'], ratings: [25, 40, 63, 80, 100], sensitivities: [30, 300], types: ['AC', 'A', 'F', 'Hpi'], specs: ['Interrupteur différentiel', 'Disjoncteur différentiel'] },
  dpn: { ratings: [2, 6, 10, 16, 20, 25, 32], curves: true },
  interrupteur: { specs: ['Simple allumage', 'Va-et-vient', 'Double allumage', 'Bouton poussoir', 'Variateur', 'Commande volet roulant', 'Étanche'] },
  prise: { specs: ['2P+T 16 A', 'Double 2P+T', '20 A', '32 A (cuisson)', 'USB', 'RJ45', 'TV', 'Étanche extérieure'] },
  alim_camera: { specs: ['12 V 1 A', '12 V 2 A', '5 V USB', 'PoE', 'Prise 2P+T dédiée'] },
  cablage: { specs: ['Ligne à tirer', 'Câble échauffé', 'Gaine à remplacer', 'Boîte de dérivation'] },
  tableau: { specs: ['Tableau à remplacer', 'Rangée à ajouter', 'Peignes / bornier', 'Repérage à refaire', 'Mise à la terre à vérifier'] },
  cable_reseau: { specs: ['Cat 6 intérieur', 'Cat 6A', 'Cat 6 extérieur (gel)', 'Fibre optique', 'Câble coaxial'] },
  prise_rj45: { specs: ['Connecteur RJ45 à sertir', 'Prise murale RJ45 simple', 'Prise murale RJ45 double', 'Keystone', 'Test / certification'] },
  camera: { specs: ['Dôme', 'Bullet', 'PTZ', 'Wi-Fi', 'PoE', 'Interphone vidéo'] },
  switch: { specs: ['PoE 4 ports', 'PoE 8 ports', 'PoE 16 ports', '24 ports', 'Non PoE'] },
  point_acces: { specs: ['Wi-Fi 6 plafonnier', 'Mural', 'Extérieur', 'Maillage (mesh)'] },
  nvr: { specs: ['4 voies', '8 voies', '16 voies', 'Disque dur à ajouter'] },
  baie: { specs: ['Baie 6U', 'Baie 9U', 'Baie 12U', 'Panneau de brassage', 'Rangement des câbles', 'Onduleur'] }
}
const PLACES = ['Tableau principal', 'Tableau divisionnaire', 'Salon', 'Cuisine', 'Chambre 1', 'Chambre 2', 'Chambre parentale', 'Salle de bain', 'Couloir', 'Garage', 'Extérieur', 'Portail', 'Terrasse', 'Bureau', 'Buanderie']
const CATEGORY_ICON: Partial<Record<InspectionCategory, string>> = {
  disjoncteur: '⏚', differentiel: '⚡', dpn: '▮', interrupteur: '◐', prise: '⊙', alim_camera: '🔌', cablage: '〰', tableau: '▦',
  cable_reseau: '〰', prise_rj45: '⧉', camera: '📷', switch: '⇄', point_acces: '📶', nvr: '▤', baie: '▥', autre: '…'
}
const CREATE_BY_DEFAULT: InspectionCategory[] = ['alim_camera', 'cable_reseau', 'prise_rj45', 'camera', 'switch', 'point_acces', 'nvr', 'baie']

type Draft = {
  category: InspectionCategory; action: InspectionAction; poles: string; rating_a: string; curve: string; sensitivity_ma: string
  diff_type: string; spec: string; location: string; quantity: number; urgency: InspectionUrgency; notes: string; photo: string | null
}
const blank = (category: InspectionCategory = 'disjoncteur'): Draft => ({
  category, action: CREATE_BY_DEFAULT.includes(category) ? 'creer' : 'remplacer', poles: category === 'dpn' ? '1P+N' : '', rating_a: '', curve: '',
  sensitivity_ma: category === 'differentiel' ? '30' : '', diff_type: '', spec: '', location: '', quantity: 1, urgency: 'normale', notes: '', photo: null
})

function Chips<T extends string | number>({ value, options, onChange, format }: { value: T | ''; options: readonly T[]; onChange(v: T | ''): void; format?: (v: T) => string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={String(o)} type="button" onClick={() => onChange(value === o ? '' : o)}
          className={cn('min-h-9 rounded-lg border px-3 text-sm transition', value === o ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted')}>
          {format ? format(o) : String(o)}
        </button>
      ))}
    </div>
  )
}

function ItemDialog({ interventionId, item, categories, onClose }: { interventionId: string; item: InspectionItem | null | undefined; categories: InspectionCategory[]; onClose(): void }) {
  const invalidate = useInvalidate()
  const [d, setD] = React.useState<Draft>(blank())
  const [saving, setSaving] = React.useState(false)
  const [photoBusy, setPhotoBusy] = React.useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)
  React.useEffect(() => {
    if (item === undefined) return
    setD(item ? {
      category: item.category, action: item.action, poles: item.poles ?? '', rating_a: item.rating_a ? String(item.rating_a) : '', curve: item.curve ?? '',
      sensitivity_ma: item.sensitivity_ma ? String(item.sensitivity_ma) : '', diff_type: item.diff_type ?? '', spec: item.spec ?? '', location: item.location ?? '',
      quantity: item.quantity, urgency: item.urgency, notes: item.notes ?? '', photo: item.photo
    } : blank(categories[0]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item])
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }))
  const opt = OPTIONS[d.category] ?? {}

  async function pickPhoto(file: File | undefined) {
    if (!file) return
    setPhotoBusy(true)
    try { set({ photo: await toPhotoDataUrl(file) }) } catch (e) { toast.error((e as Error).message) } finally { setPhotoBusy(false) }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    const row = {
      intervention_id: interventionId, category: d.category, action: d.action, poles: d.poles || null, rating_a: d.rating_a ? Number(d.rating_a) : null,
      curve: d.curve || null, sensitivity_ma: d.sensitivity_ma && d.category === 'differentiel' ? Number(d.sensitivity_ma) : null,
      diff_type: d.diff_type || null, spec: d.spec.trim() || null, location: d.location.trim() || null, quantity: d.quantity, urgency: d.urgency,
      notes: d.notes.trim() || null, photo: d.photo
    }
    try {
      if (item) unwrap(await sb.from('inspection_items').update(row).eq('id', item.id))
      else unwrap(await sb.from('inspection_items').insert(row))
      await invalidate('inspection-items')
      toast.success(item ? 'Point modifié' : 'Point ajouté au relevé')
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={item !== undefined} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <form onSubmit={save} className="space-y-4">
          <DialogHeader><DialogTitle>{item ? 'Modifier le point relevé' : 'Nouveau point relevé'}</DialogTitle></DialogHeader>
          <Field label="Appareillage">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {categories.map((k) => [k, INSPECTION_CATEGORY_LABELS[k]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setD({ ...blank(k), location: d.location, urgency: d.urgency, photo: d.photo })}
                  className={cn('flex min-h-12 items-center gap-2 rounded-lg border px-3 text-left text-sm', d.category === k ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-muted')}>
                  <span className="w-5 text-center text-base">{CATEGORY_ICON[k]}</span>{l}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Action"><Chips value={d.action} options={['remplacer', 'creer', 'reparer', 'controler'] as InspectionAction[]} format={(v) => INSPECTION_ACTION_LABELS[v]} onChange={(v) => set({ action: (v || 'remplacer') as InspectionAction })} /></Field>
          {opt.specs && <Field label="Précision"><Chips value={d.spec} options={opt.specs} onChange={(v) => set({ spec: String(v) })} /></Field>}
          {opt.poles && <Field label="Pôles"><Chips value={d.poles} options={opt.poles} onChange={(v) => set({ poles: String(v) })} /></Field>}
          {opt.ratings && <Field label="Calibre"><Chips value={d.rating_a ? Number(d.rating_a) : ''} options={opt.ratings} format={(v) => `${v} A`} onChange={(v) => set({ rating_a: v ? String(v) : '' })} /></Field>}
          {opt.curves && <Field label="Courbe"><Chips value={d.curve} options={['B', 'C', 'D']} onChange={(v) => set({ curve: String(v) })} /></Field>}
          {opt.sensitivities && <Field label="Sensibilité"><Chips value={d.sensitivity_ma ? Number(d.sensitivity_ma) : ''} options={opt.sensitivities} format={(v) => `${v} mA`} onChange={(v) => set({ sensitivity_ma: v ? String(v) : '' })} /></Field>}
          {opt.types && <Field label="Type"><Chips value={d.diff_type} options={opt.types} onChange={(v) => set({ diff_type: String(v) })} /></Field>}
          {!opt.specs && <Field label="Précision"><Input value={d.spec} onChange={(e) => set({ spec: e.target.value })} placeholder="Marque, référence, détail…" /></Field>}
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <Field label="Emplacement (pièce, tableau, repère)">
              <Input list="inspection-places" value={d.location} onChange={(e) => set({ location: e.target.value })} placeholder="Ex. Tableau principal, rangée 2" />
              <datalist id="inspection-places">{PLACES.map((p) => <option key={p} value={p} />)}</datalist>
            </Field>
            <Field label={d.category === 'cable_reseau' ? 'Longueur (m)' : 'Quantité'}>
              <div className="flex items-center gap-2">
                <Button type="button" size="icon" variant="outline" onClick={() => set({ quantity: Math.max(1, d.quantity - (d.category === 'cable_reseau' ? 5 : 1)) })} aria-label="Moins"><Minus /></Button>
                {d.category === 'cable_reseau'
                  ? <Input inputMode="numeric" className="w-20 text-center text-lg font-semibold" value={d.quantity} onChange={(e) => set({ quantity: Math.min(999, Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1)) })} />
                  : <span className="w-8 text-center text-lg font-semibold tabular-nums">{d.quantity}</span>}
                <Button type="button" size="icon" variant="outline" onClick={() => set({ quantity: Math.min(999, d.quantity + (d.category === 'cable_reseau' ? 5 : 1)) })} aria-label="Plus"><Plus /></Button>
              </div>
            </Field>
          </div>
          <Field label="Urgence"><Chips value={d.urgency} options={['normale', 'prioritaire', 'danger'] as InspectionUrgency[]} format={(v) => INSPECTION_URGENCY[v].label} onChange={(v) => set({ urgency: (v || 'normale') as InspectionUrgency })} /></Field>
          <Field label="Observation"><Textarea rows={2} value={d.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Ex. borne noircie, échauffement, appareil non conforme…" /></Field>
          <Field label="Photo">
            <div className="flex flex-wrap items-center gap-3">
              {d.photo && <img src={d.photo} alt="" className="h-24 w-32 rounded-lg border object-cover" />}
              <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = '' }} />
              <Button type="button" variant="outline" disabled={photoBusy} onClick={() => fileRef.current?.click()}>{photoBusy ? <Loader2 className="animate-spin" /> : <Camera />} {d.photo ? 'Reprendre' : 'Prendre une photo'}</Button>
              {d.photo && <Button type="button" variant="ghost" onClick={() => set({ photo: null })}><ImageOff /> Retirer</Button>}
            </div>
          </Field>
          <DialogFooter className="gap-2"><Button type="button" variant="outline" onClick={onClose}>Annuler</Button><Button type="submit" disabled={saving}>{saving && <Loader2 className="animate-spin" />} Enregistrer</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Relevé d'inspection électrique d'une intervention.
 * mode « terrain » : l'électricien saisit puis envoie le relevé (ensuite verrouillé pour lui).
 * mode « bureau » : lecture / correction ; le Co-Gérant valide l'inspection et choisit la suite
 * (travaux à planifier, travaux planifiés, ou clôture si rien à faire).
 */
export function InspectionPanel({ intervention, mode }: { intervention: Intervention; mode: 'terrain' | 'bureau' }) {
  const invalidate = useInvalidate()
  const { profile } = useAuth()
  const { data: profiles } = useProfiles()
  const { data: items } = useInspectionItems(intervention.id)
  const { data: report } = useInspectionReport(intervention.id)
  const [editing, setEditing] = React.useState<InspectionItem | null | undefined>(undefined)
  const [zoom, setZoom] = React.useState<string | null>(null)
  const [overall, setOverall] = React.useState<InspectionOverall | ''>('')
  const [observations, setObservations] = React.useState('')
  const [laborCost, setLaborCost] = React.useState('')
  const [laborNotes, setLaborNotes] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [validating, setValidating] = React.useState<{ next: 'a_planifier' | 'planifie' | 'termine'; date: string } | null>(null)
  React.useEffect(() => {
    setOverall(report?.overall ?? ''); setObservations(report?.observations ?? '')
    setLaborCost(report?.labor_cost != null ? String(report.labor_cost) : ''); setLaborNotes(report?.labor_notes ?? '')
  }, [report])
  const submitted = !!report?.submitted_at
  const validated = !!report?.validated_at
  // l'électricien peut corriger son relevé tant que le Co-Gérant ne l'a pas validé
  const editable = mode === 'bureau' || !validated
  const isAdmin = profile?.role === 'admin'
  const [correction, setCorrection] = React.useState<string | null>(null)
  const toDo = (items ?? []).filter((i) => i.action === 'remplacer' || i.action === 'creer')

  async function remove(i: InspectionItem) {
    if (!confirm(`Supprimer « ${itemLabel(i)} » du relevé ?`)) return
    try { unwrap(await sb.from('inspection_items').delete().eq('id', i.id)); await invalidate('inspection-items') } catch (e) { toast.error((e as Error).message) }
  }
  async function saveReport(send: boolean) {
    if (send) {
      if (!overall) return toast.error('Indiquez l’état général de l’installation avant d’envoyer.')
      if (overall !== 'conforme' && !laborCost.trim()) return toast.error('Indiquez le coût de votre prestation pour les travaux avant d’envoyer.')
      if (!confirm(`Envoyer le relevé (${items?.length ?? 0} point(s)) au Co-Gérant pour validation ? Vous pourrez encore le corriger tant qu’il n’est pas validé.`)) return
    }
    setBusy(true)
    try {
      unwrap(await sb.from('inspection_reports').upsert({
        intervention_id: intervention.id, overall: overall || null, observations: observations.trim() || null,
        labor_cost: laborCost.trim() ? Math.round(Number(laborCost.replace(/[\s ]/g, '').replace(',', '.'))) || 0 : null,
        labor_notes: laborNotes.trim() || null,
        ...(send ? { submitted_at: new Date().toISOString() } : {})
      }))
      await invalidate('inspection-report', 'interventions', 'intervention', 'notes')
      toast.success(send ? 'Relevé envoyé pour validation. Merci !' : submitted ? 'Corrections enregistrées' : 'Brouillon enregistré')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  function openValidation() {
    setValidating({ next: report?.overall === 'conforme' && !toDo.length ? 'termine' : 'a_planifier', date: '' })
  }
  async function validate(e: React.FormEvent) {
    e.preventDefault()
    if (!validating) return
    setBusy(true)
    try {
      await rpc('inspection_validate', { p_intervention: intervention.id, p_next: validating.next, p_start: validating.next === 'planifie' ? validating.date : null })
      await invalidate('inspection-report', 'interventions', 'intervention', 'notes', 'materials')
      toast.success(validating.next === 'termine' ? 'Relevé validé, intervention clôturée' : 'Relevé validé : matériel ajouté, travaux ' + (validating.next === 'planifie' ? 'planifiés' : 'à planifier'))
      setValidating(null)
    } catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }
  async function askCorrection(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await rpc('inspection_request_correction', { p_intervention: intervention.id, p_message: correction ?? '' })
      await invalidate('inspection-report', 'interventions', 'intervention', 'notes')
      toast.success('Correction demandée au prestataire')
      setCorrection(null)
    } catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }
  const categories: InspectionCategory[] = intervention.type === 'releve_reseau' ? NETWORK_CATEGORIES
    : intervention.type === 'inspection' ? ELECTRIC_CATEGORIES : [...new Set([...ELECTRIC_CATEGORIES, ...NETWORK_CATEGORIES])]
  const title = intervention.type === 'releve_reseau' ? 'Relevé réseau & vidéo' : intervention.type === 'inspection' ? 'Relevé d’inspection électrique' : 'Relevé de terrain'
  const grouped = entries(INSPECTION_CATEGORY_LABELS).map(([k, l]) => ({ k, l, list: (items ?? []).filter((i) => i.category === k) })).filter((g) => g.list.length)
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-base"><Zap className="size-4 text-brand" /> {title}</CardTitle>
        {editable && <Button size="sm" onClick={() => setEditing(null)}><Plus /> Ajouter un point</Button>}
      </CardHeader>
      <CardContent className="space-y-5">
        {validated && (
          <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
            <div><b>Relevé validé</b> le {formatDateTime(report!.validated_at)} par {nameOf(profiles, report!.validated_by)}.{intervention.status !== 'termine' && <> Prochaine étape : <b>les travaux</b> ({intervention.status === 'planifie' ? 'planifiés' : intervention.status === 'en_cours' ? 'en cours' : 'à planifier'}).</>}</div>
          </div>
        )}
        {submitted && !validated && (
          <div className="flex items-start gap-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            <Hourglass className="mt-0.5 size-5 shrink-0" />
            <div className="flex-1">
              <b>Envoyé le {formatDateTime(report!.submitted_at)} par {nameOf(profiles, report!.submitted_by)} — en attente de validation par le Co-Gérant.</b>
              {mode === 'terrain' && <div className="mt-0.5">Vous pouvez encore corriger le relevé : vos modifications sont signalées au bureau.</div>}
              {mode === 'bureau' && isAdmin && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} onClick={openValidation}><CheckCircle2 /> Valider le relevé</Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setCorrection('')}><Undo2 /> Demander une correction</Button>
                </div>
              )}
            </div>
          </div>
        )}
        {!submitted && report?.correction_note && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <div><b>Correction demandée par le bureau</b> le {formatDateTime(report.correction_at)} :<div className="mt-0.5 whitespace-pre-wrap">{report.correction_note}</div>{mode === 'terrain' && <div className="mt-1 text-xs">Corrigez le relevé puis renvoyez-le.</div>}</div>
          </div>
        )}
        {!items?.length && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{intervention.type === 'releve_reseau'
          ? 'Aucun point relevé. Ajoutez chaque élément à poser ou à remplacer : câbles réseau (en mètres), prises RJ45, caméras, switchs, points d’accès Wi-Fi, enregistreur, baie…'
          : 'Aucun point relevé. Ajoutez chaque appareillage à remplacer ou à créer : disjoncteurs, différentiels, DPN, interrupteurs, prises, alimentations de caméras…'}</p>}
        {grouped.map((g) => (
          <div key={g.k}>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.l} · {g.list.reduce((n, i) => n + i.quantity, 0)}</div>
            <ul className="divide-y rounded-lg border">
              {g.list.map((i) => (
                <li key={i.id} className="flex items-start gap-3 p-3">
                  {i.photo
                    ? <button type="button" onClick={() => setZoom(i.photo)} className="shrink-0"><img src={i.photo} alt="" className="size-14 rounded-md border object-cover" /></button>
                    : <span className="grid size-14 shrink-0 place-items-center rounded-md border bg-muted text-xl">{CATEGORY_ICON[i.category]}</span>}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{itemLabel(i)} <span className="text-muted-foreground">{i.category === 'cable_reseau' ? `· ${i.quantity} m` : `× ${i.quantity}`}</span></div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{INSPECTION_ACTION_LABELS[i.action]}</span>
                      {i.location && <span>· {i.location}</span>}
                      {i.urgency !== 'normale' && <StatusBadge map={INSPECTION_URGENCY} value={i.urgency} />}
                    </div>
                    {i.notes && <p className="mt-1 text-sm">{i.notes}</p>}
                  </div>
                  {editable && (
                    <div className="flex shrink-0 gap-1">
                      <Button size="icon" variant="ghost" className="size-9" onClick={() => setEditing(i)} aria-label="Modifier"><Pencil /></Button>
                      <Button size="icon" variant="ghost" className="size-9 text-muted-foreground hover:text-destructive" onClick={() => void remove(i)} aria-label="Supprimer"><Trash2 /></Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold"><ClipboardCheck className="size-4 text-primary" /> Conclusion</div>
          {editable ? (
            <>
              <Chips value={overall} options={['conforme', 'travaux_a_prevoir', 'danger'] as InspectionOverall[]} format={(v) => INSPECTION_OVERALL[v].label} onChange={(v) => setOverall(v as InspectionOverall | '')} />
              <Textarea rows={3} value={observations} onChange={(e) => setObservations(e.target.value)} placeholder="Observations générales : état du tableau, mise à la terre, conseils au client…" />
              <div className="grid gap-3 rounded-lg border bg-background p-3 sm:grid-cols-[220px_1fr]">
                <Field label={mode === 'terrain' ? 'Coût de ma prestation (FCFA)' : 'Coût du prestataire (FCFA)'} hint="Main-d’œuvre pour réaliser les travaux relevés">
                  <Input inputMode="numeric" value={laborCost} onChange={(e) => setLaborCost(e.target.value.replace(/[^\d\s]/g, ''))} placeholder="Ex. 85 000" />
                </Field>
                <Field label="Détail du coût"><Input value={laborNotes} onChange={(e) => setLaborNotes(e.target.value)} placeholder="Ex. remplacement 2 différentiels + création 2 alimentations caméras" /></Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={busy} onClick={() => void saveReport(false)}>{submitted ? 'Enregistrer les corrections' : 'Enregistrer'}</Button>
                {mode === 'terrain' && !submitted && <Button variant="brand" disabled={busy} onClick={() => void saveReport(true)}>{busy ? <Loader2 className="animate-spin" /> : <Send />} {report?.correction_note ? 'Renvoyer le relevé corrigé' : 'Envoyer le relevé pour validation'}</Button>}
              </div>
            </>
          ) : (
            <div className="space-y-2">
              {report?.overall && <StatusBadge map={INSPECTION_OVERALL} value={report.overall} />}
              <p className="whitespace-pre-wrap text-sm">{report?.observations || <span className="text-muted-foreground">Aucune observation.</span>}</p>
              {report?.labor_cost != null && <p className="text-sm"><span className="text-muted-foreground">{mode === 'terrain' ? 'Coût de ma prestation' : 'Coût du prestataire'} :</span> <b>{formatFCFA(report.labor_cost)}</b>{report.labor_notes && <span className="text-muted-foreground"> — {report.labor_notes}</span>}</p>}
              {mode === 'terrain' && <p className="text-xs text-muted-foreground">Inspection validée : pour une correction, ajoutez une note ou contactez le bureau.</p>}
            </div>
          )}
        </div>

      </CardContent>
      <ItemDialog interventionId={intervention.id} item={editing} categories={categories} onClose={() => setEditing(undefined)} />
      <Dialog open={!!validating} onOpenChange={(o) => !o && setValidating(null)}>
        <DialogContent className="max-w-md">
          <form onSubmit={validate} className="space-y-4">
            <DialogHeader><DialogTitle>Valider le relevé</DialogTitle></DialogHeader>
            <p className="text-sm text-muted-foreground">Le relevé sera verrouillé pour le prestataire{toDo.length ? `, et ${toDo.length} article(s) seront ajoutés au matériel nécessaire` : ''}{report?.labor_cost != null ? `. Coût du prestataire retenu : ${formatFCFA(report.labor_cost)}` : ''}. Quelle est la suite ?</p>
            <div className="space-y-2">
              {([['a_planifier', 'Travaux à planifier', 'Vous fixerez la date plus tard'], ['planifie', 'Travaux planifiés', 'Fixer la date maintenant'], ['termine', 'Aucun travaux : clôturer', 'Installation conforme, rien à faire']] as const).map(([k, l, h]) => (
                <label key={k} className={cn('flex cursor-pointer items-start gap-3 rounded-lg border p-3', validating?.next === k && 'border-primary bg-primary/5')}>
                  <input type="radio" name="next" className="mt-1" checked={validating?.next === k} onChange={() => setValidating((v) => v && { ...v, next: k })} />
                  <span><span className="font-medium">{l}</span><br /><span className="text-xs text-muted-foreground">{h}</span></span>
                </label>
              ))}
            </div>
            {validating?.next === 'planifie' && <Field label="Date des travaux *"><Input type="date" required value={validating.date} onChange={(e) => setValidating((v) => v && { ...v, date: e.target.value })} /></Field>}
            <DialogFooter><Button type="button" variant="outline" onClick={() => setValidating(null)}>Annuler</Button><Button type="submit" disabled={busy} className="bg-emerald-600 text-white hover:bg-emerald-700">{busy && <Loader2 className="animate-spin" />} Valider</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={correction !== null} onOpenChange={(o) => !o && setCorrection(null)}>
        <DialogContent className="max-w-md">
          <form onSubmit={askCorrection} className="space-y-4">
            <DialogHeader><DialogTitle>Demander une correction</DialogTitle></DialogHeader>
            <Field label="Ce que le prestataire doit corriger *"><Textarea rows={4} required autoFocus value={correction ?? ''} onChange={(e) => setCorrection(e.target.value)} placeholder="Ex. préciser le calibre du différentiel du tableau principal, ajouter une photo…" /></Field>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setCorrection(null)}>Annuler</Button><Button type="submit" disabled={busy}>Envoyer la demande</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!zoom} onOpenChange={(o) => !o && setZoom(null)}>
        <DialogContent className="max-w-3xl p-2">{zoom && <img src={zoom} alt="" className="max-h-[80vh] w-full rounded object-contain" />}</DialogContent>
      </Dialog>
    </Card>
  )
}
