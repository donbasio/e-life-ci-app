import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { Globe, Loader2, Pencil, Plus, RotateCcw, Router, Trash2 } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import { rpc, sb, unwrap } from '@/lib/supabase'
import { useInvalidate } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

interface RemoteAccessRow { monitor_id: string; base_url: string; token_hint: string | null; updated_at: string }

interface RouterRow { id: string; monitor_id: string; label: string; entity_id: string }

export function useRouters() {
  return useQuery({
    queryKey: ['routers'],
    queryFn: async () => unwrap<RouterRow[]>(await sb.from('monitor_routers').select('id, monitor_id, label, entity_id').order('created_at'))
  })
}

async function command(body: Record<string, string>) {
  const { error } = await sb.functions.invoke('site-command', { body })
  if (error) {
    const payload = error instanceof FunctionsHttpError ? ((await error.context.json().catch(() => null)) as { error?: string } | null) : null
    throw new Error(payload?.error ?? error.message)
  }
}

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
      await command({ monitor_id: monitorId, command: 'restart' })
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

      {access && <RoutersPanel monitorId={monitorId} />}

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

/**
 * Routeurs intégrés au Home Assistant du site (ex. ASUS TUF-AX4200, ExpertWiFi EBR63 via AsusRouter).
 * E-LIFE appuie uniquement sur le bouton de redémarrage déclaré ; aucune donnée du routeur n'est lue.
 */
function RoutersPanel({ monitorId }: { monitorId: string }) {
  const invalidate = useInvalidate()
  const { data } = useRouters()
  const routers = (data ?? []).filter((r) => r.monitor_id === monitorId)
  const [editing, setEditing] = React.useState<RouterRow | 'new' | null>(null)
  const [label, setLabel] = React.useState('')
  const [entity, setEntity] = React.useState('')
  const [saving, setSaving] = React.useState(false)
  const [busy, setBusy] = React.useState<string | null>(null)

  function open(r: RouterRow | 'new') {
    setLabel(r === 'new' ? '' : r.label)
    setEntity(r === 'new' ? '' : r.entity_id)
    setEditing(r)
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await rpc('monitor_router_save', { p_monitor: monitorId, p_id: editing === 'new' ? null : editing?.id, p_label: label, p_entity: entity })
      await invalidate('routers')
      toast.success('Routeur enregistré')
      setEditing(null)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }
  async function remove(r: RouterRow) {
    if (!confirm(`Retirer « ${r.label} » ? Le routeur ne sera plus pilotable depuis E-LIFE.`)) return
    try {
      await rpc('monitor_router_delete', { p_id: r.id })
      await invalidate('routers')
      toast.success('Routeur retiré')
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  async function reboot(r: RouterRow) {
    if (!confirm(`Redémarrer « ${r.label} » maintenant ?\n\nInternet et le Wi-Fi du client seront coupés 2 à 4 minutes, et Home Assistant sera momentanément hors ligne. L’action est enregistrée à votre nom.`)) return
    setBusy(r.id)
    try {
      await command({ router_id: r.id, command: 'router_reboot' })
      toast.success('Redémarrage du routeur lancé', { description: 'Le site repassera « En Ligne » dès que la connexion internet sera rétablie (2 à 4 minutes).' })
    } catch (err) {
      toast.error(`Redémarrage impossible : ${(err as Error).message}`)
    } finally {
      setBusy(null)
      await invalidate('site-events')
    }
  }

  return (
    <div className="mt-3 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-medium"><Router className="size-4 text-primary" /> Routeurs Pilotés</div>
        <Button size="sm" variant="outline" onClick={() => open('new')}><Plus /> Ajouter un routeur</Button>
      </div>
      {routers.length ? (
        <ul className="mt-2 divide-y rounded-lg border bg-card">
          {routers.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{r.label}</div>
                <div className="truncate font-mono text-xs text-muted-foreground">{r.entity_id}</div>
              </div>
              <Button size="sm" variant="brand" disabled={busy === r.id} onClick={() => void reboot(r)}>
                {busy === r.id ? <Loader2 className="animate-spin" /> : <RotateCcw />} Redémarrer
              </Button>
              <Button size="sm" variant="ghost" onClick={() => open(r)} aria-label="Modifier le routeur"><Pencil /></Button>
              <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => void remove(r)} aria-label="Retirer le routeur"><Trash2 /></Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">Aucun routeur. Un routeur ASUS intégré à ce Home Assistant (intégration AsusRouter) peut être redémarré depuis E-LIFE.</p>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null) }}>
        <DialogContent className="max-w-lg">
          <form onSubmit={save} className="space-y-4" autoComplete="off">
            <DialogHeader>
              <DialogTitle>{editing === 'new' ? 'Ajouter un Routeur' : 'Modifier le Routeur'}</DialogTitle>
              <DialogDescription>Le routeur doit être intégré au Home Assistant du site. E-LIFE appuie uniquement sur son bouton de redémarrage ; aucune autre donnée n’est lue.</DialogDescription>
            </DialogHeader>
            <Field label="Nom du routeur *" hint="Ex. ASUS TUF-AX4200 — Salon, ASUS ExpertWiFi EBR63">
              <Input required minLength={2} maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} />
            </Field>
            <Field label="Entité du bouton de redémarrage *" hint="Home Assistant → Paramètres → Appareils et services → AsusRouter → votre routeur → bouton « Reboot » → Paramètres → Identifiant de l’entité.">
              <Input required placeholder="button.tuf_ax4200_reboot" pattern="button\.[a-zA-Z0-9_]+" spellCheck={false} className="font-mono" value={entity} onChange={(e) => setEntity(e.target.value)} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>Annuler</Button>
              <Button type="submit" disabled={saving}>{saving && <Loader2 className="animate-spin" />} Enregistrer</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
