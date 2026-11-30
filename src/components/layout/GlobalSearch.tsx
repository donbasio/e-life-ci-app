import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Building2, KeyRound, Loader2, MapPin, Search, User } from 'lucide-react'
import { sb, unwrap } from '@/lib/supabase'
import type { SearchHit } from '@/lib/types'
import { cn } from '@/lib/utils'

const ICONS = { client: User, site: MapPin, acces: KeyRound }
const KIND_LABELS = { client: 'Client', site: 'Site', acces: 'Accès' }

/** Recherche globale : client, site, plateforme, email de compte, n° de série, IP… (coffre-fort selon les droits) */
export function GlobalSearch() {
  const navigate = useNavigate()
  const [q, setQ] = React.useState('')
  const [open, setOpen] = React.useState(false)
  const [active, setActive] = React.useState(0)
  const [term, setTerm] = React.useState('')
  const box = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 200)
    return () => clearTimeout(t)
  }, [q])
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        box.current?.querySelector('input')?.focus()
      }
    }
    const onClick = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onClick) }
  }, [])

  const { data, isFetching } = useQuery({
    queryKey: ['search', term],
    enabled: term.length >= 2,
    queryFn: async () => unwrap<SearchHit[]>(await sb.rpc('global_search', { q: term }))
  })

  function go(h: SearchHit) {
    setOpen(false)
    setQ('')
    if (h.kind === 'client') navigate(`/clients/${h.id}`)
    else if (h.kind === 'site') navigate(`/sites/${h.id}`)
    else navigate(`/sites/${h.site_id}?onglet=acces&bloc=${h.id}`)
  }

  return (
    <div ref={box} className="relative w-full max-w-xl">
      <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0) }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!data?.length) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, data.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
          if (e.key === 'Enter') go(data[active])
          if (e.key === 'Escape') setOpen(false)
        }}
        placeholder="Rechercher un client, un site, une plateforme, un email, un n° de série…"
        className="h-10 w-full rounded-lg border bg-card pl-9 pr-16 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus:border-brand focus:ring-2 focus:ring-brand/20"
      />
      <span className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border px-1.5 text-[10px] text-muted-foreground sm:block">Ctrl K</span>
      {open && term.length >= 2 && (
        <div className="absolute inset-x-0 top-full z-50 mt-1 max-h-[70vh] overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg">
          {isFetching && !data && <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Recherche…</div>}
          {data?.length === 0 && <div className="p-3 text-sm text-muted-foreground">Aucun résultat pour « {term} ».</div>}
          {data?.map((h, i) => {
            const Icon = h.kind === 'client' && h.subtitle ? ICONS.client : ICONS[h.kind] ?? Building2
            return (
              <button key={`${h.kind}-${h.id}`} type="button" onMouseEnter={() => setActive(i)} onClick={() => go(h)}
                className={cn('flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm', i === active && 'bg-accent')}>
                <Icon className={cn('size-4 shrink-0', h.kind === 'acces' ? 'text-brand' : 'text-muted-foreground')} />
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{h.title}</span><span className="block truncate text-xs text-muted-foreground">{h.subtitle}</span></span>
                <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{KIND_LABELS[h.kind]}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
