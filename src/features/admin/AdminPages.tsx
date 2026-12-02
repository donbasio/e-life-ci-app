import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Camera, ImageOff, ImageUp, KeyRound, Loader2, MoreHorizontal, Pencil, Power, Save, Trash2, UserPlus } from 'lucide-react'
import { formatDate, formatDateTime } from '@/lib/format'
import { toAvatarDataUrl, toRgbaPng } from '@/lib/image'
import { Avatar } from '@/components/Avatar'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { sb as at, unwrap } from '@/lib/supabase'
import { qk, useAdminUsers as useAtAdminUsers, useCompany as useAtCompany, useProfiles as useAtProfiles, useInvalidate } from '@/lib/api'
import { useAuth as useAtAuth } from '@/lib/auth'
import { ROLE_LABELS as AT_ROLE_LABELS, AUDIT_ENTITY_LABELS, entries } from '@/lib/labels'
import type { Company as AtCompany, Profile as AtProfile, Role as AtRole, AuditEntry } from '@/lib/types'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useVaultLog, VaultLogTable } from '../vault/VaultPage'

// ============================================================================ Utilisateurs
const COLORS = ['#1e3a8a', '#0f766e', '#7c3aed', '#b45309', '#be123c', '#0369a1', '#4d7c0f', '#334155']
function generatePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%'
  return Array.from(crypto.getRandomValues(new Uint32Array(14)), (b) => chars[b % chars.length]).join('')
}
type DState = { mode: 'create' } | { mode: 'edit'; user: AtProfile } | { mode: 'password'; user: AtProfile } | null

export function AtUsersPage() {
  const { profile: me, refreshProfile } = useAtAuth()
  const { data: users } = useAtProfiles()
  const admin = useAtAdminUsers()
  const [dialog, setDialog] = React.useState<DState>(null)
  const [f, setF] = React.useState({ email: '', full_name: '', phone: '', role: 'integrateur' as AtRole, vault_access: false, password: '', color: COLORS[0], temporary: true })

  function open(s: DState) {
    const u = s && 'user' in s ? s.user : null
    setF({ email: u?.email ?? '', full_name: u?.full_name ?? '', phone: u?.phone ?? '', role: u?.role ?? 'integrateur', vault_access: u?.vault_access ?? false, color: u?.color ?? COLORS[0], password: s?.mode === 'edit' ? '' : generatePassword(), temporary: true })
    setDialog(s)
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!dialog) return
    try {
      if (dialog.mode === 'create') {
        await admin.mutateAsync({ action: 'create', email: f.email, password: f.password, full_name: f.full_name, role: f.role, phone: f.phone || undefined, vault_access: f.vault_access, temporary: f.temporary })
        toast.success(f.temporary ? 'Compte créé. Transmettez le mot de passe temporaire : l’utilisateur devra le changer à sa première connexion.' : 'Compte créé. Transmettez le mot de passe à l’utilisateur.')
      } else if (dialog.mode === 'edit') {
        await admin.mutateAsync({ action: 'update', user_id: dialog.user.id, full_name: f.full_name, role: f.role, phone: f.phone, color: f.color, vault_access: f.vault_access })
        toast.success('Compte mis à jour')
      } else {
        await admin.mutateAsync({ action: 'reset_password', user_id: dialog.user.id, password: f.password, temporary: f.temporary })
        toast.success(f.temporary ? 'Mot de passe réinitialisé : l’utilisateur devra le changer à sa prochaine connexion.' : 'Mot de passe réinitialisé')
      }
      setDialog(null)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  const photoInput = React.useRef<HTMLInputElement>(null)
  const [photoFor, setPhotoFor] = React.useState<AtProfile | null>(null)
  const invalidateAll = useInvalidate()
  function pickPhoto(u: AtProfile) {
    setPhotoFor(u)
    photoInput.current?.click()
  }
  async function setPhoto(u: AtProfile, avatar: string | null) {
    try {
      const res = await at.from('profiles').update({ avatar }).eq('id', u.id).select('id')
      if (res.error) throw new Error(res.error.message)
      if (!res.data?.length) throw new Error('Modification refusée : réservée au Co-Gérant.')
      toast.success(avatar ? `Photo de ${u.full_name || u.email} enregistrée` : 'Photo retirée')
      await invalidateAll('profiles')
      if (u.id === me?.id) await refreshProfile()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  async function onPhotoFile(file: File | undefined) {
    if (!file || !photoFor) return
    try {
      await setPhoto(photoFor, await toAvatarDataUrl(file))
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      if (photoInput.current) photoInput.current.value = ''
    }
  }

  async function toggle(u: AtProfile) {
    if (!confirm(u.is_active ? `Désactiver le compte de ${u.full_name} ?` : `Réactiver le compte de ${u.full_name} ?`)) return
    try {
      await admin.mutateAsync({ action: 'set_active', user_id: u.id, is_active: !u.is_active })
      toast.success(u.is_active ? 'Compte désactivé' : 'Compte réactivé')
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <>
      <PageHeader title="Utilisateurs" description="Comptes E-LIFE Côte d’Ivoire. Inscriptions publiques désactivées ; seul le Co-Gérant crée les comptes." actions={<Button onClick={() => open({ mode: 'create' })}><UserPlus /> Nouvel utilisateur</Button>} />
      <input ref={photoInput} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(e) => void onPhotoFile(e.target.files?.[0])} />
      <Card className="overflow-hidden">
        <Table>
          <TableHeader><TableRow><TableHead>Utilisateur</TableHead><TableHead>Rôle</TableHead><TableHead>Coffre-fort</TableHead><TableHead>Téléphone</TableHead><TableHead>Créé le</TableHead><TableHead>Statut</TableHead><TableHead className="w-12" /></TableRow></TableHeader>
          <TableBody>
            {users?.map((u) => (
              <TableRow key={u.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <button type="button" title="Changer la photo" onClick={() => pickPhoto(u)} className="group relative rounded-full">
                      <Avatar profile={u} className="size-10" />
                      <span className="absolute inset-0 hidden items-center justify-center rounded-full bg-black/45 text-white group-hover:flex"><Camera className="size-4" /></span>
                    </button>
                    <div><div className="font-medium">{u.full_name || '—'}{u.id === me?.id && <span className="ml-2 text-xs text-muted-foreground">(vous)</span>}</div><div className="text-xs text-muted-foreground">{u.email}</div></div>
                  </div>
                </TableCell>
                <TableCell>{AT_ROLE_LABELS[u.role]}</TableCell>
                <TableCell>{u.role === 'admin' ? <Badge variant="success">Accès total</Badge> : u.role === 'integrateur' ? (u.vault_access ? <Badge variant="warning">Autorisé</Badge> : <Badge variant="slate">Fermé</Badge>) : <Badge variant="secondary">Jamais</Badge>}</TableCell>
                <TableCell>{u.phone ?? '—'}</TableCell>
                <TableCell>{formatDate(u.created_at)}</TableCell>
                <TableCell><div className="flex flex-wrap gap-1">{u.is_active ? <Badge variant="success">Actif</Badge> : <Badge variant="secondary">Désactivé</Badge>}{u.must_change_password && <Badge variant="warning">Mot de passe à changer</Badge>}</div></TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="size-8"><MoreHorizontal /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => open({ mode: 'edit', user: u })}><Pencil /> Modifier</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => open({ mode: 'password', user: u })}><KeyRound /> Réinitialiser le mot de passe</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => pickPhoto(u)}><Camera /> {u.avatar ? 'Changer la photo' : 'Ajouter une photo'}</DropdownMenuItem>
                      {u.avatar && <DropdownMenuItem onSelect={() => void setPhoto(u, null)}><ImageOff /> Retirer la photo</DropdownMenuItem>}
                      {u.id !== me?.id && <DropdownMenuItem onSelect={() => void toggle(u)}><Power /> {u.is_active ? 'Désactiver' : 'Réactiver'}</DropdownMenuItem>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-lg">
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{dialog?.mode === 'create' ? 'Nouvel utilisateur' : dialog?.mode === 'edit' ? 'Modifier le compte' : 'Réinitialiser le mot de passe'}</DialogTitle>
              {dialog?.mode !== 'edit' && <DialogDescription>Mot de passe provisoire généré : notez-le et transmettez-le à l’utilisateur.</DialogDescription>}
            </DialogHeader>
            {dialog?.mode !== 'password' && (
              <>
                {dialog?.mode === 'create' && <Field label="Email *"><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>}
                <Field label="Nom complet *"><Input required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Rôle"><NativeSelect value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as AtRole })}>{entries(AT_ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
                  <Field label="Téléphone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
                </div>
                {f.role === 'integrateur' && (
                  <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
                    <input type="checkbox" className="mt-0.5" checked={f.vault_access} onChange={(e) => setF({ ...f, vault_access: e.target.checked })} />
                    <span><span className="font-medium">Autoriser l’accès au coffre-fort</span><br /><span className="text-muted-foreground">Identifiants et mots de passe des installations clients, sauvegardes de configuration. Chaque consultation est journalisée.</span></span>
                  </label>
                )}
                {dialog?.mode === 'edit' && (
                  <Field label="Couleur">
                    <div className="flex gap-2">{COLORS.map((c) => <button key={c} type="button" onClick={() => setF({ ...f, color: c })} className={`size-7 rounded-full ring-offset-2 ${f.color === c ? 'ring-2 ring-foreground' : ''}`} style={{ backgroundColor: c }} />)}</div>
                  </Field>
                )}
              </>
            )}
            {dialog?.mode !== 'edit' && <>
              <Field label="Mot de passe provisoire" hint="10 caractères minimum"><Input required minLength={10} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} className="font-mono" /></Field>
              <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
                <input type="checkbox" className="mt-0.5" checked={f.temporary} onChange={(e) => setF({ ...f, temporary: e.target.checked })} />
                <span><span className="font-medium">Mot de passe temporaire</span><br /><span className="text-muted-foreground">À la première connexion, l’utilisateur devra choisir son propre mot de passe avant d’accéder à l’application.</span></span>
              </label>
            </>}
            <DialogFooter><Button type="button" variant="outline" onClick={() => setDialog(null)}>Annuler</Button><Button type="submit" disabled={admin.isPending}>{admin.isPending && <Loader2 className="animate-spin" />} Valider</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

// ============================================================================ Journal d'audit
const ACTION_LABELS: Record<string, string> = {
  INSERT: 'Création', UPDATE: 'Modification', DELETE: 'Suppression', STATUS: 'Changement de statut', ISSUE: 'Émission', VALIDATE: 'Validation',
  USER_CREATE: 'Création de compte', USER_UPDATE: 'Modification de compte', USER_ENABLE: 'Réactivation', USER_DISABLE: 'Désactivation', USER_RESET_PASSWORD: 'Mot de passe réinitialisé'
}

export function AtAuditPage() {
  const { data: profiles } = useAtProfiles()
  const [entity, setEntity] = React.useState('')
  const [limit, setLimit] = React.useState(100)
  const { data } = useQuery({
    queryKey: qk('audit', entity, limit),
    queryFn: async () => {
      let q = at.from('audit_log').select('*').order('created_at', { ascending: false }).limit(limit)
      if (entity) q = q.eq('entity', entity)
      return unwrap<AuditEntry[]>(await q)
    }
  })
  const who = (id: string | null) => profiles?.find((p) => p.id === id)?.full_name || (id ? 'Utilisateur' : 'Système')
  const describe = (e: AuditEntry) => {
    if (!e.changes || e.action === 'INSERT' || e.action === 'DELETE') return ''
    return Object.entries(e.changes).filter(([k]) => !['updated_at'].includes(k)).slice(0, 4).map(([k, v]) => {
      const c = v as { old?: unknown; new?: unknown } | null
      return c && typeof c === 'object' && 'new' in c ? `${k} : ${String(c.old ?? '∅')} → ${String(c.new ?? '∅')}` : k
    }).join(' · ')
  }
  const { data: vlog } = useVaultLog(300)
  return (
    <>
      <PageHeader title="Journal d’audit" description="Connexions, modifications, opérations financières et consultations du coffre-fort. Non modifiable." />
      <Tabs defaultValue="general">
      <TabsList className="mb-3"><TabsTrigger value="general">Journal général</TabsTrigger><TabsTrigger value="coffre">Accès au coffre-fort</TabsTrigger></TabsList>
      <TabsContent value="coffre"><Card className="overflow-x-auto"><VaultLogTable rows={vlog} showUser /></Card></TabsContent>
      <TabsContent value="general">
      <div className="mb-4 flex gap-2">
        <NativeSelect className="w-64" value={entity} onChange={(e) => setEntity(e.target.value)}>
          <option value="">Tous les éléments</option>
          {Object.entries(AUDIT_ENTITY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </NativeSelect>
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Utilisateur</TableHead><TableHead>Action</TableHead><TableHead>Élément</TableHead><TableHead>Détail</TableHead></TableRow></TableHeader>
          <TableBody>
            {data?.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(e.created_at)}</TableCell>
                <TableCell>{who(e.actor_id)}</TableCell>
                <TableCell><Badge variant={e.action === 'DELETE' ? 'danger' : e.action === 'ISSUE' || e.action === 'VALIDATE' ? 'success' : 'slate'}>{ACTION_LABELS[e.action] ?? e.action}</Badge></TableCell>
                <TableCell>{AUDIT_ENTITY_LABELS[e.entity] ?? e.entity}<div className="text-xs font-medium">{e.summary}</div></TableCell>
                <TableCell className="max-w-md truncate text-xs text-muted-foreground" title={describe(e)}>{describe(e)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {data?.length === limit && <div className="border-t p-3 text-center"><Button variant="ghost" onClick={() => setLimit(limit + 100)}>Afficher plus</Button></div>}
      </Card>
      </TabsContent>
      </Tabs>
    </>
  )
}

// ============================================================================ Paramètres
type CompanyForm = Omit<AtCompany, 'id'>

export function AtSettingsPage() {
  const { data: company } = useAtCompany()
  const invalidate = useInvalidate()
  const [f, setF] = React.useState<CompanyForm | null>(null)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { if (company) { const { id: _id, ...rest } = company; setF(rest) } }, [company])
  const { data: stamp } = useQuery({
    queryKey: qk('stamp'),
    queryFn: async () => ((await at.from('company_assets').select('data_url').eq('key', 'stamp').maybeSingle()).data as { data_url: string } | null)?.data_url ?? null
  })
  if (!f) return null
  const set = (p: Partial<CompanyForm>) => setF({ ...f, ...p })
  const text = (k: keyof CompanyForm, label: string, extra?: { className?: string; placeholder?: string }) => (
    <Field label={label} className={extra?.className}><Input value={(f[k] as string | null) ?? ''} placeholder={extra?.placeholder} onChange={(e) => set({ [k]: e.target.value || null } as Partial<CompanyForm>)} /></Field>
  )

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      if (!f) return
      unwrap(await at.from('company_settings').update(f).eq('id', 1))
      toast.success('Paramètres enregistrés')
      await invalidate('company')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function uploadStamp(file: File | undefined) {
    if (!file) return
    try {
      const original = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(file) })
      const dataUrl = await toRgbaPng(original, 800)
      unwrap(await at.from('company_assets').upsert({ key: 'stamp', data_url: dataUrl }))
      toast.success('Cachet enregistré')
      await invalidate('stamp')
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  async function removeStamp() {
    if (!confirm('Supprimer le cachet ?')) return
    unwrap(await at.from('company_assets').delete().eq('key', 'stamp'))
    await invalidate('stamp')
  }

  return (
    <form onSubmit={save}>
      <PageHeader title="Paramètres société" description="Coordonnées E-LIFE Côte d’Ivoire imprimées sur les proformas, devis, factures et avoirs." actions={<Button type="submit" disabled={busy}><Save /> Enregistrer</Button>} />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Identité & mentions légales</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {text('name', 'Raison sociale')}
              {text('legal_form', 'Forme juridique', { placeholder: 'SARL au capital de …' })}
              {text('ncc', 'NCC (compte contribuable)')}
              {text('rccm', 'RCCM')}
              {text('tax_center', 'Centre des impôts')}
              {text('tax_regime', 'Régime fiscal', { placeholder: 'TEE — documents en TTC' })}
              {text('bank_details', 'Coordonnées bancaires', { className: 'sm:col-span-2' })}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Coordonnées</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {text('address', 'Adresse', { className: 'sm:col-span-2' })}
              {text('city', 'Ville')}
              {text('phone', 'Téléphone fixe')}
              {text('mobile', 'Mobile')}
              {text('email', 'Email')}
              {text('website', 'Site web')}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Documents commerciaux</CardTitle><CardDescription>Numérotation automatique : PRF- (proforma), DEV- (devis), FAC- (à l’émission), AV- (à l’émission), suivis de l’année et d’un compteur.</CardDescription></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Validité des devis / proformas (jours)"><Input type="number" min={1} value={f.quote_validity_days} onChange={(e) => set({ quote_validity_days: Number(e.target.value) })} /></Field>
              <Field label="Délai de paiement des factures (jours)" hint="0 = payable à réception"><Input type="number" min={0} value={f.payment_terms_days} onChange={(e) => set({ payment_terms_days: Number(e.target.value) })} /></Field>
              <Field label="TVA par défaut (%)" hint="0 : documents en TTC sans TVA"><Input type="number" min={0} max={30} value={f.default_vat_rate} onChange={(e) => set({ default_vat_rate: Number(e.target.value) })} /></Field>
              <div />
              {text('manager_name', 'Signataire')}
              {text('manager_title', 'Qualité du signataire')}
              <Field label="Mention de bas de facture" className="sm:col-span-2"><Textarea rows={2} value={f.invoice_footer ?? ''} onChange={(e) => set({ invoice_footer: e.target.value || null })} /></Field>
              <Field label="Mention des devis et proformas" className="sm:col-span-2"><Textarea rows={2} value={f.quote_footer ?? ''} onChange={(e) => set({ quote_footer: e.target.value || null })} /></Field>
              <Field label="Échéancier d’acomptes par défaut" hint="Une ligne par échéance : libellé ; pourcentage (total 100 %)" className="sm:col-span-2">
                <Textarea rows={3} className="font-mono text-xs" value={f.default_installments.map((t) => `${t.label} ; ${t.pct}`).join('\n')}
                  onChange={(e) => set({ default_installments: e.target.value.split('\n').map((l) => l.split(';')).filter((x) => x[0]?.trim()).map(([label, pct]) => ({ label: label.trim(), pct: Number(pct) || 0 })) })} />
              </Field>
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader><CardTitle className="text-base">Cachet de l’entreprise</CardTitle><CardDescription>Apposé automatiquement sous la signature des factures et avoirs émis.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex min-h-36 items-center justify-center rounded-lg border border-dashed bg-muted/30 p-4">
              {stamp ? <img src={stamp} alt="Cachet E-LIFE Côte d’Ivoire" className="max-h-36" /> : <span className="text-sm text-muted-foreground">Aucun cachet</span>}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" asChild><label className="cursor-pointer"><ImageUp /> Importer (PNG)<input type="file" hidden accept="image/png,image/jpeg" onChange={(e) => void uploadStamp(e.target.files?.[0])} /></label></Button>
              {stamp && <Button type="button" variant="ghost" className="text-destructive" onClick={() => void removeStamp()}><Trash2 /> Retirer</Button>}
            </div>
          </CardContent>
        </Card>
      </div>
    </form>
  )
}


