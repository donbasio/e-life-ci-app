import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
export const isConfigured = Boolean(url && anonKey)

/** Client Supabase (clé publishable). Sécurité : RLS + chiffrement serveur du coffre-fort. */
// Session conservée le temps de l'onglet / de l'application uniquement (sessionStorage) :
// fermer le navigateur ou l'application installée déconnecte. Une ancienne session restée
// dans localStorage (versions précédentes) est effacée.
const sessionStore = (() => {
  try {
    localStorage.removeItem('elife-auth')
    return window.sessionStorage
  } catch {
    return undefined
  }
})()

export const sb = createClient(url ?? 'http://localhost:54321', anonKey ?? 'public-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'elife-auth', storage: sessionStore }
})

export const SITES_BUCKET = 'sites'

export function toFrenchError(error: unknown): string {
  const e = error as { message?: string; code?: string } | null
  if (!e?.message) return 'Une erreur inattendue est survenue.'
  switch (e.code) {
    case '23505': return 'Cet enregistrement existe déjà (doublon : NCC, code article…).'
    case '23503': return 'Opération impossible : cet élément est utilisé par d’autres données (sites, devis, factures…).'
    case '23514': return 'Données invalides : vérifiez les champs obligatoires (NCC pour une entreprise, email…).'
    case '42501': return 'Accès refusé : votre rôle ne permet pas cette action.'
  }
  if (e.message === 'Invalid login credentials') return 'Email ou mot de passe incorrect.'
  return e.message
}

export function unwrap<T>(res: { data: unknown; error: unknown }): T {
  if (res.error) throw new Error(toFrenchError(res.error))
  return res.data as T
}

export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(toFrenchError(error))
  return data as T
}
