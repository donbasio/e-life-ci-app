import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowDown, ArrowUp, KeyRound, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import { rpc, sb, unwrap } from '@/lib/supabase'
import { nameOf, useInvalidate, useProfiles } from '@/lib/api'
import { entries, VAULT_CATEGORY_LABELS } from '@/lib/labels'
import { VAULT_TEMPLATES } from '@/lib/vault-templates'
import type { VaultCategory, VaultEntry, VaultField } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EmptyState } from '@/components/PageHeader'
import { PlainValue, SecretValue } from './SecretValue'

// Colonnes autorisées (le chiffré n'est jamais lisible via l'API)
const FIELD_COLS = 'id, entry_id, position, label, value_text, is_secret, updated_at'

export const CATEGORY_COLORS: Record<VaultCategory, string> = {
  loxone: '#69BE28', home_assistant: '#18BCF2', tuya: '#FF4800', autre: '#8FA8B0', reseau: '#00546E', video: '#7C3AED', energie: '#E8A735'
}

export function useVault(siteId: string) {
  return useQuery({
    queryKey: ['vault', siteId],
    queryFn: async () => {
      const list = unwrap<VaultEntry[]>(await sb.from('vault_entries').select('*').eq('site_id', siteId).order('category').order('title'))
      const fields = list.length ? unwrap<VaultField[]>(await sb.from('vault_fields').select(FIELD_COLS).in('entry_id', list.map((e) => e.id)).order('position')) : []
      return list.map((e) => ({ ...e, fields: fields.filter((f) => f.entry_id === e.id) }))
    }
  })
}

type EntryWithFields = VaultEntry & { fields: VaultField[] }

/** Coffre-fort d'un site : blocs d'accès par plateforme, extensibles */
export function VaultPanel({ siteId, focusId }: { siteId: string; focusId?: string | null }) {
  const { data, isLoading } = useVault(siteId)
  const { data: profiles } = useProfiles()
  const invalidate = useInvalidate()
  const [editing, setEditing] = React.useState<EntryWithFields | null | undefined>(undefined)

  React.useEffect(() => {
    if (focusId && data) document.getElementById(`bloc-${focusId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [focusId, data])

  async function remove(e: EntryWithFields) {
    if (!confirm(`Supprimer définitivement le bloc « ${e.title} » et tous ses identifiants ?`)) return
    try {
      await rpc('vault_delete_entry', { p_entry_id: e.id })
      toast.success('Bloc supprimé')
      await invalidate('vault')
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="size-4 text-[#69BE28]" /> Secrets chiffrés (AES-256) ; chaque révélation ou copie est journalisée.</p>
        <Button onClick={() => setEditing(null)}><Plus /> Ajouter un bloc d’accès</Button>
      </div>
      {!isLoading && !data?.length && <EmptyState icon={KeyRound} title="Aucun accès enregistré">Ajoutez un bloc : Miniserver Loxone, Home Assistant, compte Tuya, routeur, NVR…</EmptyState>}
      <div className="grid gap-4 xl:grid-cols-2">
        {data?.map((e) => (
          <Card key={e.id} id={`bloc-${e.id}`} className={cn(focusId === e.id && 'ring-2 ring-brand')}>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-3">
              <div className="min-w-0">
                <Badge variant="outline" className="mb-1.5 gap-1.5"><span className="size-2 rounded-full" style={{ backgroundColor: CATEGORY_COLORS[e.category] }} />{e.platform_name || VAULT_CATEGORY_LABELS[e.category]}</Badge>
                <CardTitle className="truncate text-base">{e.title}</CardTitle>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button size="icon" variant="ghost" className="size-8" title="Modifier" onClick={() => setEditing(e)}><Pencil /></Button>
                <Button size="icon" variant="ghost" className="size-8 text-muted-foreground hover:text-destructive" title="Supprimer" onClick={() => void remove(e)}><Trash2 /></Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-1">
              {e.fields.map((f) => (
                <div key={f.id} className="grid grid-cols-[minmax(0,40%)_1fr] items-center gap-2 border-b py-1 last:border-0">
                  <span className="truncate text-sm text-muted-foreground" title={f.label}>{f.label}</span>
                  {f.is_secret ? <SecretValue fieldId={f.id} /> : <PlainValue value={f.value_text} />}
                </div>
              ))}
              {e.notes && <p className="whitespace-pre-line pt-2 text-sm text-muted-foreground">{e.notes}</p>}
              <p className="pt-2 text-xs text-muted-foreground">Mis à jour le {formatDateTime(e.updated_at)}{e.updated_by ? ` par ${nameOf(profiles, e.updated_by)}` : ''}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <EntryDialog siteId={siteId} entry={editing} onClose={() => setEditing(undefined)} />
    </div>
  )
}

interface DraftField { id?: string; label: string; value: string; is_secret: boolean; hasSecret?: boolean; changed?: boolean }

function EntryDialog({ siteId, entry, onClose }: { siteId: string; entry: EntryWithFields | null | undefined; onClose(): void }) {
  const invalidate = useInvalidate()
  const [category, setCategory] = React.useState<VaultCategory>('loxone')
  const [title, setTitle] = React.useState('')
  const [platformName, setPlatformName] = React.useState('')
  const [notes, setNotes] = React.useState('')
  const [fields, setFields] = React.useState<DraftField[]>([])
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (entry === undefined) return
    if (entry) {
      setCategory(entry.category); setTitle(entry.title); setPlatformName(entry.platform_name ?? ''); setNotes(entry.notes ?? '')
      setFields(entry.fields.map((f) => ({ id: f.id, label: f.label, value: f.value_text ?? '', is_secret: f.is_secret, hasSecret: f.is_secret })))
    } else applyTemplate('loxone')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry])

  function applyTemplate(c: VaultCategory) {
    setCategory(c)
    setTitle(VAULT_TEMPLATES[c].title)
    setPlatformName('')
    setNotes('')
    setFields(VAULT_TEMPLATES[c].fields.map((f) => ({ label: f.label, value: '', is_secret: !!f.is_secret })))
  }
  const upd = (i: number, p: Partial<DraftField>) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...p } : f)))
  const move = (i: number, d: -1 | 1) => setFields((fs) => {
    const j = i + d
    if (j < 0 || j >= fs.length) return fs
    const c = [...fs];[c[i], c[j]] = [c[j], c[i]]; return c
  })

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    setBusy(true)
    try {
      await rpc('vault_save_entry', {
        p: {
          id: entry?.id, site_id: siteId, category, title, platform_name: platformName, notes,
          fields: fields.map((f) => ({
            id: f.id, label: f.label, is_secret: f.is_secret,
            // Secret existant non retapé : null = valeur conservée
            value: f.is_secret && f.hasSecret && !f.changed ? null : f.value
          }))
        }
      })
      toast.success('Bloc d’accès enregistré (secrets chiffrés)')
      await invalidate('vault')
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={entry !== undefined} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{entry ? 'Modifier le bloc d’accès' : 'Nouveau bloc d’accès'}</DialogTitle>
            <DialogDescription>Les champs marqués « secret » sont chiffrés côté serveur et ne sont jamais affichés en clair sans action journalisée.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Catégorie">
              <NativeSelect value={category} onChange={(e) => (entry ? setCategory(e.target.value as VaultCategory) : applyTemplate(e.target.value as VaultCategory))}>
                {entries(VAULT_CATEGORY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Nom du bloc *"><Input required value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            {category === 'autre' && <Field label="Plateforme" className="sm:col-span-2"><Input value={platformName} onChange={(e) => setPlatformName(e.target.value)} placeholder="KNX, Zigbee, SwitchBot, Ajax, Somfy…" /></Field>}
          </div>
          <div className="space-y-2">
            <div className="text-sm font-medium">Champs</div>
            {fields.map((f, i) => (
              <div key={f.id ?? `n${i}`} className="grid grid-cols-[1fr_1.3fr_auto] items-center gap-2 sm:grid-cols-[1fr_1.4fr_auto_auto]">
                <Input value={f.label} onChange={(e) => upd(i, { label: e.target.value })} placeholder="Libellé" />
                <Input
                  type={f.is_secret ? 'password' : 'text'}
                  autoComplete="new-password"
                  value={f.value}
                  placeholder={f.is_secret && f.hasSecret && !f.changed ? '•••••••• (inchangé)' : f.is_secret ? 'Secret' : 'Valeur'}
                  onChange={(e) => upd(i, { value: e.target.value, changed: true })}
                />
                <label className="flex items-center gap-1.5 whitespace-nowrap text-xs" title="Chiffré et masqué">
                  <input type="checkbox" checked={f.is_secret} onChange={(e) => upd(i, { is_secret: e.target.checked, changed: true, value: '' })} /> Secret
                </label>
                <div className="col-span-3 flex justify-end gap-0.5 sm:col-span-1">
                  <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => move(i, -1)}><ArrowUp /></Button>
                  <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => move(i, 1)}><ArrowDown /></Button>
                  <Button type="button" size="icon" variant="ghost" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => setFields(fields.filter((_, j) => j !== i))}><Trash2 /></Button>
                </div>
              </div>
            ))}
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setFields([...fields, { label: '', value: '', is_secret: false }])}><Plus /> Champ</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setFields([...fields, { label: 'Mot de passe', value: '', is_secret: true }])}><Lock /> Champ secret</Button>
            </div>
          </div>
          <Field label="Notes techniques"><Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Annuler</Button><Button type="submit" disabled={busy}>Enregistrer</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
