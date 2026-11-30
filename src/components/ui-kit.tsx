import { PLATFORM_COLORS, PLATFORM_GROUPS, PLATFORM_LABELS } from '@/lib/labels'
import type { Platform } from '@/lib/types'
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

/** Toutes les solutions d'un site, en pastilles */
export function SolutionsDots({ site, className }: { site: { solutions?: Platform[] | null; platform: Platform }; className?: string }) {
  const list = site.solutions?.length ? site.solutions : [site.platform]
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
      {list.map((k) => <PlatformDot key={k} color={PLATFORM_COLORS[k]} label={PLATFORM_LABELS[k]} />)}
    </span>
  )
}

/** Choix multiple des solutions d'un site (boutons à cocher, groupés) */
export function SolutionsPicker({ value, onChange, compact }: { value: Platform[]; onChange(v: Platform[]): void; compact?: boolean }) {
  const toggle = (k: Platform) => {
    if (value.includes(k)) { if (value.length > 1) onChange(value.filter((x) => x !== k)) }
    else onChange([...value, k])
  }
  return (
    <div className={cn('space-y-2', compact && 'space-y-1.5')} role="group" aria-label="Solutions">
      {PLATFORM_GROUPS.map((g) => (
        <div key={g.label} className="flex flex-wrap items-center gap-1.5">
          {!compact && <span className="w-36 shrink-0 text-xs font-medium text-muted-foreground">{g.label}</span>}
          {g.items.map((k) => {
            const on = value.includes(k)
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => toggle(k)}
                className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                  on ? 'border-transparent bg-primary text-primary-foreground' : 'bg-background text-foreground hover:bg-muted')}>
                <span className="size-2 rounded-full" style={{ backgroundColor: PLATFORM_COLORS[k], boxShadow: on ? '0 0 0 1.5px #fff' : undefined }} />
                {PLATFORM_LABELS[k]}
                {on && value[0] === k && value.length > 1 && <span className="opacity-75">· principale</span>}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
