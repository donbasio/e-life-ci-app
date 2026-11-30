import * as React from 'react'
import { toast } from 'sonner'
import { BookOpen, Plus, Search } from 'lucide-react'
import { formatFCFA } from '@/lib/format'
import { sb, unwrap } from '@/lib/supabase'
import { useCatalog, useInvalidate } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import type { CatalogItem } from '@/lib/types'
import { EmptyState, PageHeader } from '@/components/PageHeader'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { FilterBar } from '@/components/ui-kit'

export function CatalogPage() {
  const { can } = useAuth()
  const { data, isLoading } = useCatalog()
  const [cat, setCat] = React.useState('tous')
  const [search, setSearch] = React.useState('')
  const [editing, setEditing] = React.useState<CatalogItem | null | undefined>(undefined)
  const categories = [...new Set(data?.map((c) => c.category))]
  const s = search.trim().toLowerCase()
  const list = data?.filter((c) => (cat === 'tous' || c.category === cat) && (!s || [c.code, c.label, c.description].some((v) => v?.toLowerCase().includes(s))))
  return (
    <>
      <PageHeader title="Catalogue" description="Équipements Loxone, Home Assistant, Tuya, réseau, vidéosurveillance et prestations. Prix vide : saisi au devis." actions={can('catalog.write') && <Button onClick={() => setEditing(null)}><Plus /> Nouvel article</Button>} />
      <div className="mb-4 flex flex-col gap-3">
        <FilterBar value={cat} onChange={setCat} options={[['tous', 'Tout'], ...categories.map((c) => [c, c] as [string, string])]} />
        <div className="relative w-full max-w-sm"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Code, désignation…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      </div>
      <Card className="overflow-hidden">
        {!isLoading && !list?.length ? <div className="p-6"><EmptyState icon={BookOpen} title="Aucun article" /></div> : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Désignation</TableHead><TableHead>Catégorie</TableHead><TableHead>Unité</TableHead><TableHead className="text-right">Prix TTC</TableHead></TableRow></TableHeader>
              <TableBody>
                {list?.map((c) => (
                  <TableRow key={c.id} className={can('catalog.write') ? 'cursor-pointer' : ''} onClick={() => can('catalog.write') && setEditing(c)}>
                    <TableCell className="font-mono text-xs">{c.code}</TableCell>
                    <TableCell><div className="font-medium">{c.label}{!c.is_active && <Badge variant="secondary" className="ml-2">Inactif</Badge>}</div><div className="text-xs text-muted-foreground">{c.description}</div></TableCell>
                    <TableCell className="text-muted-foreground">{c.category}</TableCell>
                    <TableCell className="text-muted-foreground">{c.unit}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.unit_price ? formatFCFA(c.unit_price) : <span className="text-muted-foreground">au devis</span>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
      <CatalogDialog item={editing} categories={categories} onClose={() => setEditing(undefined)} />
    </>
  )
}

function CatalogDialog({ item, categories, onClose }: { item: CatalogItem | null | undefined; categories: string[]; onClose(): void }) {
  const invalidate = useInvalidate()
  const { can } = useAuth()
  const [f, setF] = React.useState({ code: '', category: 'Loxone', label: '', description: '', unit: 'u', unit_price: '', is_active: true })
  React.useEffect(() => {
    if (item === undefined) return
    setF(item ? { code: item.code, category: item.category, label: item.label, description: item.description ?? '', unit: item.unit, unit_price: item.unit_price ? String(item.unit_price) : '', is_active: item.is_active } : { code: '', category: 'Loxone', label: '', description: '', unit: 'u', unit_price: '', is_active: true })
  }, [item])
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    try {
      const row = { code: f.code.trim().toUpperCase(), category: f.category.trim(), label: f.label.trim(), description: f.description.trim() || null, unit: f.unit.trim() || 'u', unit_price: f.unit_price ? Number(f.unit_price) : null, is_active: f.is_active }
      if (item) unwrap(await sb.from('catalog_items').update(row).eq('id', item.id))
      else unwrap(await sb.from('catalog_items').insert(row))
      toast.success('Article enregistré')
      await invalidate('catalog')
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  async function remove() {
    if (!item || !confirm(`Supprimer « ${item.label} » ? (préférez « inactif » s’il figure déjà sur des devis)`)) return
    try {
      unwrap(await sb.from('catalog_items').delete().eq('id', item.id))
      await invalidate('catalog')
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  return (
    <Dialog open={item !== undefined} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader><DialogTitle>{item ? 'Modifier l’article' : 'Nouvel article'}</DialogTitle></DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Code *"><Input required value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
            <Field label="Catégorie *"><Input required list="cats" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /><datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist></Field>
            <Field label="Désignation *" className="sm:col-span-2"><Input required value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
            <Field label="Description" className="sm:col-span-2"><Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <Field label="Unité"><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="u, m, jour, forfait, an" /></Field>
            <Field label="Prix TTC (FCFA)" hint="Vide = prix saisi à chaque devis"><Input type="number" min={0} step={500} value={f.unit_price} onChange={(e) => setF({ ...f, unit_price: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Article actif</label>
          </div>
          <DialogFooter>
            {item && can('delete') && <Button type="button" variant="ghost" className="mr-auto text-destructive" onClick={() => void remove()}>Supprimer</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button><Button type="submit">Enregistrer</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
