import { Plus, Trash2 } from 'lucide-react'
import { computeTotals, lineHT } from '@/lib/billing'
import { formatFCFA } from '@/lib/format'
import type { CatalogItem, SaleLine } from '@/lib/types'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export const emptyLine = (vat = 0): SaleLine => ({ catalog_id: null, position: 0, label: '', quantity: 1, unit_price_ht: 0, discount_pct: 0, vat_rate: vat })

/** Lignes de document : articles du catalogue (prix repris s'il est renseigné) ou lignes libres, en TTC */
export function LinesEditor({ lines, onChange, readOnly, catalog, vat = 0 }: { lines: SaleLine[]; onChange(l: SaleLine[]): void; readOnly?: boolean; catalog: CatalogItem[] | undefined; vat?: number }) {
  const totals = computeTotals(lines)
  const upd = (i: number, p: Partial<SaleLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...p } : l)))
  const hasVat = lines.some((l) => Number(l.vat_rate) > 0)
  const unit = hasVat ? 'HT' : 'TTC'
  const categories = [...new Set((catalog ?? []).filter((c) => c.is_active).map((c) => c.category))]
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <Table className="min-w-[720px] table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead>Désignation</TableHead>
              <TableHead className="w-24 text-right">Qté</TableHead>
              <TableHead className="w-40 text-right">P.U. {unit} (FCFA)</TableHead>
              <TableHead className="w-24 text-right">Remise %</TableHead>
              <TableHead className="w-36 text-right">Total {unit}</TableHead>
              {!readOnly && <TableHead className="w-12" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l, i) => (
              <TableRow key={l.id ?? `n${i}`} className="hover:bg-transparent">
                <TableCell>{readOnly ? <span className="font-medium">{l.label}</span> : <Input value={l.label} onChange={(e) => upd(i, { label: e.target.value })} placeholder="Désignation" />}</TableCell>
                <TableCell className="text-right">{readOnly ? Number(l.quantity) : <Input className="text-right" type="number" min={0.01} step="any" value={l.quantity} onChange={(e) => upd(i, { quantity: Number(e.target.value) })} />}</TableCell>
                <TableCell className="text-right tabular-nums">{readOnly ? formatFCFA(l.unit_price_ht, false) : (
                  <Input className="text-right" type="number" min={0} step={500} aria-invalid={!(Number(l.unit_price_ht) > 0)} placeholder="Prix" value={Number(l.unit_price_ht) > 0 ? l.unit_price_ht : ''} onChange={(e) => upd(i, { unit_price_ht: Number(e.target.value) })} />
                )}</TableCell>
                <TableCell className="text-right">{readOnly ? `${Number(l.discount_pct)} %` : <Input className="text-right" type="number" min={0} max={100} value={l.discount_pct} onChange={(e) => upd(i, { discount_pct: Number(e.target.value) })} />}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatFCFA(lineHT(l), false)}</TableCell>
                {!readOnly && <TableCell><Button type="button" size="icon" variant="ghost" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => onChange(lines.filter((_, j) => j !== i))}><Trash2 /></Button></TableCell>}
              </TableRow>
            ))}
            {!lines.length && <TableRow><TableCell colSpan={6} className="py-6 text-center text-muted-foreground">Aucune ligne.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-6">
        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect className="w-full sm:w-96" value="" onChange={(e) => {
              const c = catalog?.find((x) => x.id === e.target.value)
              if (c) onChange([...lines, { ...emptyLine(vat), catalog_id: c.id, label: c.label, unit_price_ht: Number(c.unit_price ?? 0) }])
            }}>
              <option value="">+ Ajouter depuis le catalogue…</option>
              {categories.map((cat) => (
                <optgroup key={cat} label={cat}>
                  {catalog?.filter((c) => c.is_active && c.category === cat).map((c) => <option key={c.id} value={c.id}>{c.label}{c.unit_price ? ` — ${formatFCFA(c.unit_price)}` : ''}</option>)}
                </optgroup>
              ))}
            </NativeSelect>
            <Button type="button" variant="outline" onClick={() => onChange([...lines, emptyLine(vat)])}><Plus /> Ligne libre</Button>
          </div>
        ) : <div />}
        <dl className="w-full space-y-1.5 rounded-lg border bg-muted/30 p-4 text-sm sm:w-80">
          {totals.vat > 0 && (<>
            <div className="flex justify-between"><dt className="text-muted-foreground">Total HT</dt><dd className="tabular-nums">{formatFCFA(totals.ht)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">TVA</dt><dd className="tabular-nums">{formatFCFA(totals.vat)}</dd></div>
          </>)}
          <div className={`flex justify-between text-base font-semibold ${totals.vat > 0 ? 'border-t pt-2' : ''}`}><dt>Total TTC</dt><dd className="tabular-nums">{formatFCFA(totals.ttc)}</dd></div>
        </dl>
      </div>
      {!readOnly && lines.some((l) => !(Number(l.unit_price_ht) > 0)) && <p className="text-sm text-destructive">Renseignez le prix de chaque ligne.</p>}
    </div>
  )
}
