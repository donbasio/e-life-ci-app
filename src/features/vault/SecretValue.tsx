import * as React from 'react'
import { toast } from 'sonner'
import { Check, Copy, Eye, EyeOff, Loader2 } from 'lucide-react'
import { rpc } from '@/lib/supabase'
import { useInvalidate } from '@/lib/api'
import { Button } from '@/components/ui/button'

const REVEAL_SECONDS = 15

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Repli pour les navigateurs sans accès presse-papiers (HTTP, anciens mobiles)
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
}

/** Valeur secrète : toujours masquée ; « Révéler » 15 s puis re-masquage ; « Copier » en 1 clic. Chaque action est journalisée côté serveur. */
export function SecretValue({ fieldId, empty }: { fieldId: string; empty?: boolean }) {
  const invalidate = useInvalidate()
  const [plain, setPlain] = React.useState<string | null>(null)
  const [left, setLeft] = React.useState(0)
  const [busy, setBusy] = React.useState<'reveal' | 'copy' | null>(null)
  const [copied, setCopied] = React.useState(false)

  React.useEffect(() => {
    if (plain === null) return
    const t = setInterval(() => setLeft((l) => {
      if (l <= 1) { setPlain(null); return 0 }
      return l - 1
    }), 1000)
    return () => clearInterval(t)
  }, [plain])
  // Masque immédiatement si l'onglet passe en arrière-plan
  React.useEffect(() => {
    const hide = () => { if (document.hidden) setPlain(null) }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])

  async function reveal() {
    if (plain !== null) { setPlain(null); return }
    setBusy('reveal')
    try {
      const v = await rpc<string>('vault_reveal', { p_field_id: fieldId, p_action: 'reveal' })
      setPlain(v)
      setLeft(REVEAL_SECONDS)
      void invalidate('vault-log')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  async function copy() {
    setBusy('copy')
    try {
      const v = await rpc<string>('vault_reveal', { p_field_id: fieldId, p_action: 'copy' })
      await copyText(v)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
      toast.success('Copié dans le presse-papiers')
      void invalidate('vault-log')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  if (empty) return <span className="text-sm text-muted-foreground">—</span>
  return (
    <div className="flex min-w-0 items-center gap-1">
      <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 font-mono text-sm" title={plain ?? undefined}>
        {plain ?? '••••••••••'}
      </code>
      {plain !== null && <span className="w-7 text-center text-xs tabular-nums text-muted-foreground">{left}s</span>}
      <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => void reveal()} disabled={!!busy} title={plain !== null ? 'Masquer' : `Révéler ${REVEAL_SECONDS} secondes`}>
        {busy === 'reveal' ? <Loader2 className="animate-spin" /> : plain !== null ? <EyeOff /> : <Eye />}
      </Button>
      <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => void copy()} disabled={!!busy} title="Copier">
        {busy === 'copy' ? <Loader2 className="animate-spin" /> : copied ? <Check className="text-[#69BE28]" /> : <Copy />}
      </Button>
    </div>
  )
}

/** Valeur non secrète (IP, URL, n° de série…) avec copie simple */
export function PlainValue({ value }: { value: string | null }) {
  const [copied, setCopied] = React.useState(false)
  if (!value) return <span className="text-sm text-muted-foreground">—</span>
  const isUrl = /^https?:\/\//i.test(value)
  return (
    <div className="flex min-w-0 items-center gap-1">
      {isUrl
        ? <a href={value} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate px-2 py-1 font-mono text-sm text-primary hover:underline">{value}</a>
        : <span className="min-w-0 flex-1 truncate px-2 py-1 font-mono text-sm">{value}</span>}
      <Button type="button" size="icon" variant="ghost" className="size-8" title="Copier"
        onClick={async () => { await copyText(value); setCopied(true); setTimeout(() => setCopied(false), 1500) }}>
        {copied ? <Check className="text-[#69BE28]" /> : <Copy />}
      </Button>
    </div>
  )
}
