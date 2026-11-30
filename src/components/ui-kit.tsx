import { PLATFORM_GROUPS, PLATFORM_LABELS } from '@/lib/labels'
import * as React from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'

export function FilterBar<T extends string>({ value, onChange, options }: { value: T; onChange(v: T): void; options: [T, string][] }) {
  return (
    <div className="inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1">
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)}
          className={cn('rounded-md px-3 py-1 text-sm', value === v ? 'bg-card font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
          {l}
        </button>
      ))}
    </div>
  )
}

export function StatCard({ label, value, hint, icon: Icon, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon: LucideIcon; tone?: 'brand' | 'teal' | 'warning' | 'success' }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
          <div className="font-display mt-2 whitespace-nowrap text-xl font-semibold tabular-nums">{value}</div>
          {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
        </div>
        <div className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg',
          tone === 'warning' ? 'bg-amber-50 text-amber-700' : tone === 'success' ? 'bg-lime-50 text-lime-700' : tone === 'teal' ? 'bg-cyan-50 text-primary' : 'bg-brand-soft text-brand')}>
          <Icon className="size-4" />
        </div>
      </div>
    </Card>
  )
}

export function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children ?? '—'}</dd>
    </div>
  )
}

export function PlatformDot({ color, label }: { color: string; label: string }) {
  return <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ backgroundColor: color }} />{label}</span>
}

export const qty = (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })

/** Options groupées « Solution principale » (Domotique / Réseaux & sécurité) */
export function PlatformOptions() {
  return (<>
    {PLATFORM_GROUPS.map((g) => (
      <optgroup key={g.label} label={g.label}>
        {g.items.map((k) => <option key={k} value={k}>{PLATFORM_LABELS[k]}</option>)}
      </optgroup>
    ))}
  </>)
}
