import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { toRgbaPng } from './image'
import { sb, unwrap } from './supabase'
import type { CatalogItem, Client, Company, Kpis, Profile, Role, Site } from './types'

export const qk = (...parts: unknown[]) => parts

export function useInvalidate() {
  const qc = useQueryClient()
  return (...keys: string[]) => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

export function useProfiles() {
  return useQuery({
    queryKey: ['profiles'],
    queryFn: async () => unwrap<Profile[]>(await sb.from('profiles').select('*').order('full_name')),
    staleTime: 5 * 60_000
  })
}

export function useCompany() {
  return useQuery({
    queryKey: ['company'],
    queryFn: async () => unwrap<Company>(await sb.from('company_settings').select('*').eq('id', 1).single()),
    staleTime: 10 * 60_000
  })
}

export function useClients() {
  return useQuery({ queryKey: ['clients'], queryFn: async () => unwrap<Client[]>(await sb.from('clients').select('*').order('name')) })
}

export function useSites() {
  return useQuery({ queryKey: ['sites'], queryFn: async () => unwrap<Site[]>(await sb.from('sites').select('*').order('name')) })
}

export function useCatalog(activeOnly = false) {
  return useQuery({
    queryKey: ['catalog', activeOnly],
    queryFn: async () => {
      let q = sb.from('catalog_items').select('*').order('category').order('label')
      if (activeOnly) q = q.eq('is_active', true)
      return unwrap<CatalogItem[]>(await q)
    }
  })
}

export function useKpis() {
  return useQuery({ queryKey: ['kpis'], queryFn: async () => unwrap<Kpis>(await sb.rpc('dashboard_kpis')) })
}

export async function fetchStampForPdf(): Promise<string | null> {
  const { data } = await sb.from('company_assets').select('data_url').eq('key', 'stamp').maybeSingle()
  const raw = (data as { data_url: string } | null)?.data_url
  if (!raw) return null
  try {
    return await toRgbaPng(raw)
  } catch {
    return raw
  }
}

export type UserAction =
  | { action: 'create'; email: string; password: string; full_name: string; role: Role; phone?: string; vault_access?: boolean; temporary?: boolean }
  | { action: 'update'; user_id: string; full_name?: string; role?: Role; phone?: string; color?: string; vault_access?: boolean }
  | { action: 'set_active'; user_id: string; is_active: boolean }
  | { action: 'reset_password'; user_id: string; password: string; temporary?: boolean }

export function useAdminUsers() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (body: UserAction) => {
      const { data, error } = await sb.functions.invoke('admin-users', { body })
      if (error) {
        if (error instanceof FunctionsHttpError) {
          const payload = (await error.context.json().catch(() => null)) as { error?: string } | null
          throw new Error(payload?.error ?? error.message)
        }
        throw new Error(error.message)
      }
      return data as { ok?: boolean; user_id?: string }
    },
    onSuccess: () => void invalidate('profiles')
  })
}

export const nameOf = <T extends { id: string; name?: string; full_name?: string }>(list: T[] | undefined, id: string | null | undefined) => {
  const x = list?.find((i) => i.id === id)
  return x ? (x.name ?? x.full_name ?? '—') : '—'
}
