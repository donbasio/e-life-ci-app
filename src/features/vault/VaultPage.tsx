import * as React from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Eye, KeyRound, Copy as CopyIcon } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import { sb, unwrap } from '@/lib/supabase'
import { nameOf, useClients, useProfiles, useSites } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { entries, VAULT_CATEGORY_LABELS } from '@/lib/labels'
import type { VaultAccess, VaultCategory, VaultEntry } from '@/lib/types'
import { PageHeader, EmptyState } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { FilterBar } from '@/components/ui-kit'
import { Avatar } from '@/components/Avatar'
import { CATEGORY_COLORS } from './VaultPanel'

export function useVaultLog(limit = 20) {
  return useQuery({
    queryKey: ['vault-log', limit],
    queryFn: async () => unwrap<VaultAccess[]>(await sb.from('vault_access_log').select('*').order('created_at', { ascending: false }).limit(limit))
  })
}

export function VaultLogTable({ rows, showUser }: { rows?: VaultAccess[]; showUser?: boolean }) {
  const { data: profiles } = useProfiles()
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Date</TableHead>{showUser && <TableHead>Utilisateur</TableHead>}<TableHead>Action</TableHead><TableHead>Accès</TableHead><TableHead>Site / client</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows?.map((r) => (
          <TableRow key={r.id}>
            <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(r.created_at)}</TableCell>
            {showUser && <TableCell><span className="inline-flex items-center gap-2"><Avatar profile={profiles?.find((p) => p.id === r.user_id)} className="size-6 text-[10px]" />{nameOf(profiles, r.user_id)}</span></TableCell>}
            <TableCell>{r.action === 'reveal' ? <Badge variant="warning"><Eye className="mr-1 size-3" /> Révélé</Badge> : <Badge variant="info"><CopyIcon className="mr-1 size-3" /> Copié</Badge>}</TableCell>
            <TableCell><div className="font-medium">{r.field_label}</div><div className="text-xs text-muted-foreground">{r.entry_title}</div></TableCell>
            <TableCell>{r.site_id ? <Link className="hover:underline" to={`/sites/${r.site_id}?onglet=acces`}>{r.site_name}</Link> : r.site_name}<div className="text-xs text-muted-foreground">{r.client_name}</div></TableCell>
          </TableRow>
        ))}
        {!rows?.length && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Aucun accès consulté.</TableCell></TableRow>}
      </TableBody>
    </Table>
  )
}

/** Vue globale du coffre-fort : tous les blocs d'accès, tous sites confondus */
export function VaultPage() {
  const { can } = useAuth()
  const { data: sites } = useSites()
  const { data: clients } = useClients()
  const [cat, setCat] = React.useState<VaultCategory | 'tous'>('tous')
  const { data, isLoading } = useQuery({
    queryKey: ['vault', 'all'],
    queryFn: async () => unwrap<VaultEntry[]>(await sb.from('vault_entries').select('*').order('updated_at', { ascending: false }))
  })
  const { data: log } = useVaultLog(15)
  const list = data?.filter((e) => cat === 'tous' || e.category === cat)
  const site = (id: string) => sites?.find((s) => s.id === id)

  return (
    <>
      <PageHeader title="Coffre-fort des accès" description="Tous les blocs d’accès par site. Utilisez la recherche en haut (Ctrl K) pour retrouver un accès par client, plateforme, email, n° de série ou IP." />
      <div className="mb-4"><FilterBar<VaultCategory | 'tous'> value={cat} onChange={setCat} options={[['tous', 'Toutes les plateformes'], ...entries(VAULT_CATEGORY_LABELS)]} /></div>
      <div className="grid gap-6 xl:grid-cols-[1fr_440px]">
        <Card className="overflow-hidden">
          {!isLoading && !list?.length ? <div className="p-6"><EmptyState icon={KeyRound} title="Aucun accès">Ajoutez les accès depuis la fiche d’un site, onglet « Coffre-fort ».</EmptyState></div> : (
            <Table>
              <TableHeader><TableRow><TableHead>Bloc d’accès</TableHead><TableHead>Plateforme</TableHead><TableHead>Site</TableHead><TableHead>Client</TableHead><TableHead>Mis à jour</TableHead></TableRow></TableHeader>
              <TableBody>
                {list?.map((e) => {
                  const s = site(e.site_id)
                  return (
                    <TableRow key={e.id}>
                      <TableCell><Link className="font-medium hover:underline" to={`/sites/${e.site_id}?onglet=acces&bloc=${e.id}`}>{e.title}</Link></TableCell>
                      <TableCell><span className="inline-flex items-center gap-1.5 text-sm"><span className="size-2 rounded-full" style={{ backgroundColor: CATEGORY_COLORS[e.category] }} />{e.platform_name || VAULT_CATEGORY_LABELS[e.category]}</span></TableCell>
                      <TableCell>{s?.name ?? '—'}</TableCell>
                      <TableCell className="text-muted-foreground">{nameOf(clients, s?.client_id)}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(e.updated_at)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </Card>
        <Card className="h-fit overflow-hidden">
          <CardHeader><CardTitle className="text-base">{can('admin.access') ? 'Derniers accès consultés' : 'Mes derniers accès consultés'}</CardTitle></CardHeader>
          <CardContent className="p-0"><VaultLogTable rows={log} showUser={can('admin.access')} /></CardContent>
        </Card>
      </div>
    </>
  )
}
