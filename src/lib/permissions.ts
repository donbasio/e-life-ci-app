import type { Profile, Role } from './types'

/** Matrice d'affichage — la sécurité réelle est appliquée par la RLS et les fonctions serveur */
const MATRIX = {
  'billing.access': ['admin', 'commercial'],
  'catalog.write': ['admin', 'commercial'],
  'billing.override': ['admin'],
  'delete': ['admin'],
  'admin.access': ['admin'],
  'supervision.access': ['admin', 'integrateur'],
  'team.access': ['admin', 'integrateur', 'commercial'],
  'field.access': ['electricien', 'technicien_reseau']
} as const satisfies Record<string, readonly Role[]>

export type Permission = keyof typeof MATRIX | 'vault.access'

export function can(profile: Profile | null | undefined, p: Permission): boolean {
  if (!profile?.is_active) return false
  if (p === 'vault.access') return profile.role === 'admin' || (profile.role === 'integrateur' && profile.vault_access)
  return (MATRIX[p] as readonly Role[]).includes(profile.role)
}
