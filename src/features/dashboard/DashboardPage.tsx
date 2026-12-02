import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CalendarClock, HardHat, FileText, HandCoins, Receipt, Wallet } from 'lucide-react'
import { formatDate, formatFCFA } from '@/lib/format'
import { sb, unwrap } from '@/lib/supabase'
import { nameOf, useKpis, useSites } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { entries, PLATFORM_COLORS, PLATFORM_LABELS, RENEWAL_LABELS, SITE_STATUS_CHOICES } from '@/lib/labels'
import type { Platform, Renewal } from '@/lib/types'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { StatCard } from '@/components/ui-kit'
import { useVaultLog, VaultLogTable } from '../vault/VaultPage'
import { useInterventions } from '@/lib/interventions'
import { INTERVENTION_STATUS, INTERVENTION_TYPE_LABELS } from '@/lib/labels'
import { StatusBadge } from '@/components/StatusBadge'
import { PendingValidationBanner } from '../inspections/Banners'

export function DashboardPage() {
  const { profile, can } = useAuth()
  const { data: k } = useKpis()
  const { data: sites } = useSites()
  const { data: renewals } = useQuery({
    queryKey: ['renewals-due'],
    queryFn: async () => {
      const limit = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
      return unwrap<Renewal[]>(await sb.from('site_renewals').select('*').eq('done', false).lte('due_date', limit).order('due_date').limit(15))
    }
  })
  const { data: log } = useVaultLog(8)
  const platforms = entries(PLATFORM_LABELS).map(([p, label]) => ({ p, label, n: k?.sites_by_platform?.[p as Platform] ?? 0 }))
  const totalActive = platforms.reduce((a, x) => a + x.n, 0)
  const today = new Date().toISOString().slice(0, 10)
  const month = new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })

  return (
    <>
      <PageHeader title={`Bonjour${profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}`} description={`Tableau de bord E-LIFE Côte d’Ivoire · ${month}`} />
      <PendingValidationBanner />
      {can('billing.access') && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="CA Facturé du Mois" value={formatFCFA(k?.month_revenue)} hint="Factures émises − avoirs" icon={Receipt} />
          <StatCard label="Encaissements du Mois" value={formatFCFA(k?.month_collected)} icon={HandCoins} tone="success" />
          <Link to="/factures?filtre=impayees"><StatCard label="Reste Dû Clients" value={formatFCFA(k?.receivables)} hint={k?.overdue_invoices ? `${k.overdue_invoices} facture(s) en retard` : 'Aucun retard'} icon={Wallet} tone={k?.overdue_invoices ? 'warning' : 'teal'} /></Link>
          <Link to="/devis"><StatCard label="Proformas / Devis en Attente" value={k?.quotes_pending ?? '—'} hint={`${formatFCFA(k?.quotes_pending_amount)} envoyés ou acceptés`} icon={FileText} tone="teal" /></Link>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="text-base">Sites Actifs par Solution</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {platforms.map(({ p, label, n }) => (
              <div key={p}>
                <div className="mb-1 flex justify-between text-sm"><span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ backgroundColor: PLATFORM_COLORS[p] }} />{label}</span><span className="font-medium tabular-nums">{n}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${totalActive ? (n / totalActive) * 100 : 0}%`, backgroundColor: PLATFORM_COLORS[p] }} /></div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2 border-t pt-3">
              {SITE_STATUS_CHOICES.map(([st, m]) => <Badge key={st} variant={m.variant}>{m.label} · {(k?.sites_by_status?.[st] ?? 0) + (st === 'service' ? k?.sites_by_status?.maintenance ?? 0 : 0)}</Badge>)}
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden xl:col-span-2">
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="size-4 text-brand" /> Renouvellements à Venir (30 jours)</CardTitle></CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Échéance</TableHead><TableHead>Site</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Montant</TableHead></TableRow></TableHeader>
              <TableBody>
                {renewals?.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.label}<div className="text-xs font-normal text-muted-foreground">{RENEWAL_LABELS[r.kind]}</div></TableCell>
                    <TableCell><Link className="hover:underline" to={`/sites/${r.site_id}`}>{nameOf(sites, r.site_id)}</Link></TableCell>
                    <TableCell>{r.due_date < today ? <Badge variant="danger"><AlertTriangle className="mr-1 size-3" />{formatDate(r.due_date)}</Badge> : <Badge variant="warning">{formatDate(r.due_date)}</Badge>}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.amount ? formatFCFA(r.amount) : '—'}</TableCell>
                  </TableRow>
                ))}
                {!renewals?.length && <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Aucun renouvellement dans les 30 jours (Nabu Casa, DNS, maintenance…).</TableCell></TableRow>}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
      <UpcomingInterventions />
      {can('vault.access') && (
        <Card className="mt-6 overflow-hidden">
          <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle className="text-base">Derniers Accès Consultés</CardTitle><Link to="/coffre-fort" className="text-sm text-primary hover:underline">Coffre-fort</Link></CardHeader>
          <CardContent className="overflow-x-auto p-0"><VaultLogTable rows={log} showUser={can('admin.access')} /></CardContent>
        </Card>
      )}
    </>
  )
}

/** Prochains chantiers et interventions en cours (toute l'équipe) */
function UpcomingInterventions() {
  const { data: list } = useInterventions()
  const { data: sites } = useSites()
  const rows = (list ?? []).filter((i) => ['a_planifier', 'planifie', 'en_cours', 'en_attente'].includes(i.status))
    .sort((a, b) => (a.status === 'en_cours' ? -1 : 0) - (b.status === 'en_cours' ? -1 : 0) || (a.planned_start ?? '9999').localeCompare(b.planned_start ?? '9999'))
    .slice(0, 6)
  return (
    <Card className="mt-6 overflow-hidden">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base"><HardHat className="size-4 text-brand" /> Chantiers en Cours et à Venir</CardTitle>
        <Link to="/interventions" className="text-sm text-primary hover:underline">Tout voir</Link>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableBody>
            {rows.map((i) => (
              <TableRow key={i.id}>
                <TableCell><Link className="font-medium hover:underline" to={`/interventions/${i.id}`}>{i.title}</Link><div className="text-xs text-muted-foreground">{nameOf(sites, i.site_id)} · {INTERVENTION_TYPE_LABELS[i.type]}</div></TableCell>
                <TableCell className="text-sm">{i.planned_start ? formatDate(i.planned_start, 'EEE d MMM') : 'À planifier'}</TableCell>
                <TableCell className="text-right"><StatusBadge map={INTERVENTION_STATUS} value={i.status} /></TableCell>
              </TableRow>
            ))}
            {!rows.length && <TableRow><TableCell colSpan={3} className="py-6 text-center text-muted-foreground">Aucun chantier en cours ou prévu.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
