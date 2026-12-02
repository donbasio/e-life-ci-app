import type * as React from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Loader2, ShieldAlert } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import type { Permission } from '@/lib/permissions'

export function FullScreenLoader() {
  return <div className="flex h-full items-center justify-center text-muted-foreground"><Loader2 className="size-6 animate-spin" /></div>
}

export function RequireAuth() {
  const { session, profile, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullScreenLoader />
  if (!session) return <Navigate to="/connexion" replace state={{ from: location }} />
  if (!profile) return <FullScreenLoader />
  // Mot de passe temporaire : changement obligatoire avant toute autre page
  if (profile.must_change_password && location.pathname !== '/nouveau-mot-de-passe') return <Navigate to="/nouveau-mot-de-passe" replace />
  return <Outlet />
}

/** Accueil selon le rôle : l'électricien arrive sur ses interventions */
export function HomeRedirect({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth()
  if (profile?.role === 'electricien' || profile?.role === 'technicien_reseau') return <Navigate to="/mes-interventions" replace />
  return <>{children}</>
}

export function Require({ permission }: { permission: Permission }) {
  const { can } = useAuth()
  if (!can(permission)) {
    return (
      <div className="mx-auto mt-24 max-w-md text-center">
        <ShieldAlert className="mx-auto mb-4 size-10 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Accès restreint</h2>
        <p className="mt-1 text-sm text-muted-foreground">Votre rôle ne permet pas d’accéder à ce module. Contactez le Co-Gérant si nécessaire.</p>
      </div>
    )
  }
  return <Outlet />
}
