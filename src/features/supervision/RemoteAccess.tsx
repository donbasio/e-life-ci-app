import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { Globe, Loader2, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import { rpc, sb, unwrap } from '@/lib/supabase'
import { useInvalidate } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

interface RemoteAccessRow { monitor_id: string; base_url: string; token_hint: string | null; updated_at: string }

export function useRemoteAccess() {
  return useQuery({
    queryKey: ['remote-access'],
    queryFn: async () => unwrap<RemoteAccessRow[]>(await sb.from('monitor_remote_access').select('monitor_id, base_url, token_hint, updated_at'))
  })
}

/**
 * Accès à distance d'un Home Assistant (adresse Nabu Casa / DynDNS + jeton administrateur)
 * et bouton « Redémarrer ». Le jeton est chiffré en base et n'est jamais relu par l'application.
 */
export function HomeAssistantRemote({ monitorId, name, online }: { monitorId: string; name: string; online: boolean }) {
  const invalidate = useInvalidate()
  const { data } = useRemoteAccess()
  const access = data?.find((r) => r.monitor_id === monitorId)
  const [open, setOpen] = React.useState(false)
  const [url, setUrl] = React.useState('')
  const [token, setToken] = React.useState('')
  const [saving, setSaving] = React.useState(false)
  const [restarting, setRestarting] = React.useState(false)

  function edit() {
    setUrl(access?.base_url ?? '')
    setToken('')
    setOpen(true)
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await rpc('monitor_set_remote', { p_monitor: monitorId, p_url: url, p_token: token })
      await invalidate('remote-access')
      toast.success('Accès à distance enregistré (jeton chiffré)')
      setOpen(false)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
      setToken('')
    }
  }
  async function remove() {
    if (!confirm(`Retirer l’accès à distance de « ${name} » ? Le jeton chiffré sera supprimé.`)) return
    try {
      await rpc('monitor_set_remote', { p_monitor: monitorId, p_url: null, p_token: null })
      await invalidate('remote-access')
      toast.success('Accès à distance retiré')
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  async function restart() {
    if (!confirm(`Redémarrer « ${name} » maintenant ?\n\nL’installation du client sera indisponible 1 à 3 minutes. L’action est enregistrée à votre nom.`)) return
    setRestarting(true)
    try {
      const { error } = await sb.functions.invoke('site-command', { body: { monitor_id: monitorId, command: 'restart' } })
      if (error) {
        const payload = error instanceof FunctionsHttpError ? ((await error.context.json().catch(() => null)) as { error?: string } | null) : null
        throw new Error(payload?.error ?? error.message)
      }
      toast.success('Redémarrage lancé', { description: 'Home Assistant repassera « En ligne » à son prochain signal de vie, en général en 1 à 3 minutes.' })
    } catch (err) {
      toast.error(`Redémarrage impossible : ${(err as Error).message}`)
    } finally {
      setRestarting(false)
      await invalidate('site-events')
    }
  }

  return (
    <div className="rounded-lg border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm">
          <div className="flex items-center gap-1.5 font-medium"><Globe className="size-4 text-primary" /> Accès à distance (administrateur)</div>
          {access
            ? <div className="truncate text-xs text-muted-foreground">{access.base_url} · jeton …{access.token_hint} · {formatDateTime(access.updated_at)}</div>
            : <div className="text-xs text-muted-foreground">Non configuré : nécessaire pour redémarrer Home Assistant depuis E-LIFE.</div>}
        </div>
        <div className="flex flex-wrap gap-2">
          {access && (
            <Button size="sm" variant="brand" disabled={restarting} onClick={() => void restart()} title={online ? undefined : 'Home Assistant semble hors ligne : la commande risque de ne pas aboutir'}>
              {restarting ? <Loader2 className="animate-spin" /> : <RotateCcw />} Redémarrer
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={edit}><Pencil /> {access ? 'Modifier' : 'Configurer'}</Button>
          {access && <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => void remove()} aria-label="Retirer l’accès à distance"><Trash2 /></Button>}
        </div>
      </div>

      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setToken('') }}>
        <DialogContent className="max-w-lg">
          <form onSubmit={save} className="space-y-4" autoComplete="off">
            <DialogHeader>
              <DialogTitle>Accès à Distance — {name}</DialogTitle>
              <DialogDescription>Le jeton est chiffré dès l’enregistrement et ne sera plus jamais affiché. E-LIFE l’utilise uniquement pour redémarrer Home Assistant ; chaque redémarrage est tracé.</DialogDescription>
            </DialogHeader>
            <Field label="Adresse de Home Assistant depuis internet *" hint="Nabu Casa (https://xxxx.ui.nabu.casa) ou votre adresse DynDNS en HTTPS. Pas d’adresse locale (192.168…).">
              <Input required type="url" placeholder="https://xxxx.ui.nabu.casa" value={url} onChange={(e) => setUrl(e.target.value)} />
            </Field>
            <Field label={access ? 'Nouveau jeton (laisser vide pour garder l’actuel)' : 'Jeton d’accès longue durée *'} hint="Home Assistant → votre profil (compte administrateur) → Sécurité → Jetons d’accès longue durée → Créer un jeton.">
              <Input type="password" required={!access} autoComplete="new-password" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Annuler</Button>
              <Button type="submit" disabled={saving}>{saving && <Loader2 className="animate-spin" />} Enregistrer</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
