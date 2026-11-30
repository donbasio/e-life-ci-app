import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Download, FileUp, Loader2, Lock, Trash2 } from 'lucide-react'
import { formatBytes, formatDateTime } from '@/lib/format'
import { sb, SITES_BUCKET, toFrenchError, unwrap } from '@/lib/supabase'
import { nameOf, useInvalidate, useProfiles } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { entries, FILE_KIND_LABELS, SENSITIVE_FILE_KINDS } from '@/lib/labels'
import type { FileKind, SiteFile } from '@/lib/types'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

/** Schémas électriques, plans, sauvegardes .Loxone / snapshots HA, PV de réception, fiches d'intervention */
export function SiteFiles({ siteId }: { siteId: string }) {
  const { profile, can } = useAuth()
  const { data: profiles } = useProfiles()
  const invalidate = useInvalidate()
  const kinds = entries(FILE_KIND_LABELS).filter(([k]) => can('vault.access') || !SENSITIVE_FILE_KINDS.includes(k))
  const [kind, setKind] = React.useState<FileKind>('schema_electrique')
  const [busy, setBusy] = React.useState(false)
  const input = React.useRef<HTMLInputElement>(null)
  const { data } = useQuery({
    queryKey: ['site-files', siteId],
    queryFn: async () => unwrap<SiteFile[]>(await sb.from('site_files').select('*').eq('site_id', siteId).order('created_at', { ascending: false }))
  })

  async function upload(files: FileList | null) {
    if (!files?.length) return
    setBusy(true)
    try {
      for (const f of Array.from(files)) {
        if (f.size > 50 * 1024 * 1024) throw new Error(`${f.name} dépasse 50 Mo.`)
        const safe = f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_')
        const path = `${siteId}/${kind}/${crypto.randomUUID()}-${safe}`
        const up = await sb.storage.from(SITES_BUCKET).upload(path, f, { contentType: f.type || 'application/octet-stream' })
        if (up.error) throw new Error(toFrenchError(up.error))
        unwrap(await sb.from('site_files').insert({ site_id: siteId, kind, path, file_name: f.name, size_bytes: f.size, mime_type: f.type || null }))
      }
      toast.success('Fichier ajouté')
      await invalidate('site-files')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  async function open(f: SiteFile) {
    const { data: signed, error } = await sb.storage.from(SITES_BUCKET).createSignedUrl(f.path, 120, { download: f.file_name })
    if (error || !signed) return toast.error(toFrenchError(error))
    window.open(signed.signedUrl, '_blank', 'noopener')
  }
  async function remove(f: SiteFile) {
    if (!confirm(`Supprimer « ${f.file_name} » ?`)) return
    try {
      await sb.storage.from(SITES_BUCKET).remove([f.path])
      unwrap(await sb.from('site_files').delete().eq('id', f.id))
      await invalidate('site-files')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <Card className="overflow-hidden">
      <CardContent className="flex flex-wrap items-center gap-2 pt-6">
        <NativeSelect className="w-64" value={kind} onChange={(e) => setKind(e.target.value as FileKind)}>
          {kinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </NativeSelect>
        <input ref={input} type="file" multiple hidden onChange={(e) => void upload(e.target.files)} />
        <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <FileUp />} Ajouter un fichier</Button>
        {!can('vault.access') && <p className="text-xs text-muted-foreground">Les sauvegardes de configuration (identifiants) sont réservées aux personnes autorisées au coffre-fort.</p>}
      </CardContent>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Fichier</TableHead><TableHead>Type</TableHead><TableHead>Ajouté</TableHead><TableHead className="w-24" /></TableRow></TableHeader>
          <TableBody>
            {data?.map((f) => (
              <TableRow key={f.id}>
                <TableCell><div className="font-medium">{f.file_name}</div><div className="text-xs text-muted-foreground">{formatBytes(f.size_bytes)}</div></TableCell>
                <TableCell>{SENSITIVE_FILE_KINDS.includes(f.kind) && <Lock className="mr-1 inline size-3 text-brand" />}{FILE_KIND_LABELS[f.kind]}</TableCell>
                <TableCell className="text-muted-foreground">{formatDateTime(f.created_at)}<div className="text-xs">{nameOf(profiles, f.uploaded_by)}</div></TableCell>
                <TableCell className="text-right">
                  <Button size="icon" variant="ghost" className="size-8" title="Télécharger" onClick={() => void open(f)}><Download /></Button>
                  {(can('admin.access') || f.uploaded_by === profile?.id) && <Button size="icon" variant="ghost" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => void remove(f)}><Trash2 /></Button>}
                </TableCell>
              </TableRow>
            ))}
            {!data?.length && <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Aucun fichier.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </Card>
  )
}
