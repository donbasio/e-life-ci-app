import * as React from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  BookOpen, ChevronsUpDown, FileMinus2, FileText, KeyRound, LayoutDashboard, LogOut, MapPin, Menu, Receipt, Settings,
  HardHat, Radio, ShieldCheck, UserSquare2, Users, X, type LucideIcon
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/lib/auth'
import { ROLE_LABELS } from '@/lib/labels'
import type { Permission } from '@/lib/permissions'
import { IdleLogout } from '@/components/IdleLogout'
import { Logo } from '@/components/Logo'
import { Avatar } from '@/components/Avatar'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { GlobalSearch } from './GlobalSearch'
import { useLiveStatuses, useSupervisionRealtime } from '@/lib/supervision'
import { useInterventionsRealtime } from '@/lib/interventions'
import { usePendingValidations } from '@/features/inspections/Banners'
import { nameOf, useSites } from '@/lib/api'

interface NavItem { to: string; label: string; icon: LucideIcon; permission?: Permission }

const NAV: { section: string; items: NavItem[] }[] = [
  { section: 'Terrain', items: [
    { to: '/mes-interventions', label: 'Mes interventions', icon: HardHat, permission: 'field.access' }
  ] },
  { section: 'Activité', items: [
    { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, permission: 'team.access' },
    { to: '/clients', label: 'Clients', icon: UserSquare2, permission: 'team.access' },
    { to: '/sites', label: 'Sites & installations', icon: MapPin, permission: 'team.access' },
    { to: '/interventions', label: 'Chantiers & interventions', icon: HardHat, permission: 'team.access' }
  ] },
  { section: 'Suivi technique', items: [
    { to: '/supervision', label: 'Supervision en direct', icon: Radio, permission: 'supervision.access' },
    { to: '/coffre-fort', label: 'Coffre-fort des accès', icon: KeyRound, permission: 'vault.access' }
  ] },
  { section: 'Commercial', items: [
    { to: '/devis', label: 'Proformas & devis', icon: FileText, permission: 'billing.access' },
    { to: '/factures', label: 'Factures', icon: Receipt, permission: 'billing.access' },
    { to: '/avoirs', label: 'Avoirs', icon: FileMinus2, permission: 'billing.access' },
    { to: '/catalogue', label: 'Catalogue', icon: BookOpen, permission: 'team.access' }
  ] },
  { section: 'Administration', items: [
    { to: '/admin/utilisateurs', label: 'Utilisateurs', icon: Users, permission: 'admin.access' },
    { to: '/admin/audit', label: 'Journal d’audit', icon: ShieldCheck, permission: 'admin.access' },
    { to: '/admin/parametres', label: 'Paramètres', icon: Settings, permission: 'admin.access' }
  ] }
]

export function AppLayout() {
  const { profile, can, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = React.useState(false)
  React.useEffect(() => setOpen(false), [location.pathname])
  // Supervision : abonnement temps réel global + pastille (sites en alerte ou hors ligne)
  const { data: sites } = useSites()
  const { data: live } = useLiveStatuses()
  useSupervisionRealtime((id) => nameOf(sites, id))
  useInterventionsRealtime()
  const pendingCount = usePendingValidations().length
  const issues = (live ?? []).filter((x) => x.state === 'alerte' || x.state === 'hors_ligne').length

  const sidebar = (
    <aside className="safe-top flex h-full w-72 flex-col bg-sidebar text-sidebar-foreground lg:w-64">
      <div className="flex items-center justify-between border-b border-white/10 px-6 py-5">
        <Logo variant="dark" />
        <button type="button" className="rounded-md p-1 text-sidebar-muted hover:text-white lg:hidden" onClick={() => setOpen(false)} aria-label="Fermer le menu"><X className="size-5" /></button>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        {NAV.map(({ section, items }) => {
          const visible = items.filter((i) => !i.permission || can(i.permission))
          if (!visible.length) return null
          return (
            <div key={section}>
              <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted">{section}</div>
              <ul className="space-y-0.5">
                {visible.map(({ to, label, icon: Icon }) => (
                  <li key={to}>
                    <NavLink to={to} end={to === '/'} className={({ isActive }) => cn(
                      'relative flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                      isActive ? 'bg-sidebar-accent font-medium text-white before:absolute before:inset-y-1.5 before:-left-3 before:w-[3px] before:rounded-r before:bg-brand'
                        : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-white')}>
                      <Icon className="size-4" />{label}
                      {to === '/interventions' && pendingCount > 0 && <span className="ml-auto rounded-full bg-[#E86C35] px-1.5 text-[11px] font-semibold leading-5 text-white" title="Relevés à valider">{pendingCount}</span>}
                      {to === '/supervision' && issues > 0 && <span className="ml-auto rounded-full bg-[#E86C35] px-1.5 text-[11px] font-semibold leading-5 text-white">{issues}</span>}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </nav>
      <div className="safe-bottom border-t border-white/10 p-3">
        <DropdownMenu>
          <DropdownMenuTrigger className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left outline-none hover:bg-sidebar-accent/60">
            <Avatar profile={profile} className="size-9" />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-sm font-medium">{profile?.full_name || profile?.email}</div>
              <div className="truncate text-xs text-sidebar-muted">{profile && ROLE_LABELS[profile.role]}</div>
            </div>
            <ChevronsUpDown className="size-4 text-sidebar-muted" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-60">
            <DropdownMenuLabel>{profile?.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={async () => { await signOut(); navigate('/connexion', { replace: true }) }}><LogOut /> Se déconnecter</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  )

  return (
    <div className="flex h-full">
      <div className="hidden lg:block">{sidebar}</div>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className="relative h-full w-fit">{sidebar}</div>
        </div>
      )}
      <IdleLogout />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="safe-top sticky top-0 z-30 flex items-center gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur lg:px-8">
          <button type="button" className="rounded-md p-2 hover:bg-accent lg:hidden" onClick={() => setOpen(true)} aria-label="Ouvrir le menu"><Menu className="size-5" /></button>
          {can('team.access') && <GlobalSearch />}
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1400px] px-4 py-6 lg:px-8 lg:py-8"><Outlet /></div>
        </main>
      </div>
    </div>
  )
}
