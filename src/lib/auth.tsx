import * as React from 'react'
import type { Session } from '@supabase/supabase-js'
import { sb, toFrenchError } from './supabase'
import { can as canDo, type Permission } from './permissions'
import type { Profile } from './types'

interface AuthValue {
  session: Session | null
  profile: Profile | null
  loading: boolean
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  refreshProfile(): Promise<void>
  can(p: Permission): boolean
}

const Ctx = React.createContext<AuthValue | null>(null)

async function fetchProfile(id: string): Promise<Profile | null> {
  const { data, error } = await sb.from('profiles').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(toFrenchError(error))
  return data as Profile | null
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null)
  const [profile, setProfile] = React.useState<Profile | null>(null)
  const [loading, setLoading] = React.useState(true)

  const load = React.useCallback(async (s: Session | null) => {
    if (!s) return setProfile(null)
    try {
      const p = await fetchProfile(s.user.id)
      if (!p?.is_active) {
        await sb.auth.signOut()
        setSession(null)
        setProfile(null)
        return
      }
      setProfile(p)
    } catch {
      setProfile(null)
    }
  }, [])

  React.useEffect(() => {
    let mounted = true
    void sb.auth.getSession().then(async ({ data }) => {
      if (!mounted) return
      setSession(data.session)
      await load(data.session)
      setLoading(false)
    })
    const { data: sub } = sb.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') setTimeout(() => void load(s), 0)
    })
    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [load])

  const value = React.useMemo<AuthValue>(() => ({
    session,
    profile,
    loading,
    async signIn(email, password) {
      const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password })
      if (error) throw new Error(toFrenchError(error))
      const p = await fetchProfile(data.user.id)
      if (!p?.is_active) {
        await sb.auth.signOut()
        throw new Error('Ce compte est désactivé. Contactez le Co-Gérant.')
      }
      await sb.rpc('log_login') // journal d'audit : connexion
      setProfile(p)
    },
    async signOut() {
      await sb.auth.signOut()
      setProfile(null)
    },
    refreshProfile: () => load(session),
    can: (p) => canDo(profile, p)
  }), [session, profile, loading, load])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthValue {
  const v = React.useContext(Ctx)
  if (!v) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return v
}
