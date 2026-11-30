import * as React from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { isConfigured } from '@/lib/supabase'
import { LOGOUT_REASON_KEY } from '@/components/IdleLogout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import logoLight from '@/assets/logo-elife-light.png'
import logo from '@/assets/logo-elife-horizontal.png'

export function LoginPage() {
  const { session, profile, signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname ?? '/'
  const [idle] = React.useState(() => {
    try { const r = sessionStorage.getItem(LOGOUT_REASON_KEY); sessionStorage.removeItem(LOGOUT_REASON_KEY); return r === 'inactivite' } catch { return false }
  })
  if (session && profile) return <Navigate to={from} replace />

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setPending(true)
    try {
      await signIn(email, password)
      navigate(from, { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-12 text-sidebar-foreground lg:flex">
        <div className="pointer-events-none absolute -right-32 -top-32 size-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(232,108,53,.28),transparent)]" />
        <div className="pointer-events-none absolute -bottom-40 -left-24 size-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(0,84,110,.55),transparent)]" />
        <img src={logoLight} alt="E-LIFE Côte d’Ivoire" className="relative w-40 select-none" draggable={false} />
        <div className="relative max-w-md">
          <h1 className="text-3xl font-semibold leading-tight text-white">La maison <span className="text-brand">intelligente</span>, gérée avec exigence.</h1>
          <p className="mt-4 text-sidebar-muted">Clients, installations Loxone, Home Assistant et Tuya, coffre-fort des accès chiffré, devis et factures.</p>
          <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1 text-xs text-sidebar-muted"><ShieldCheck className="size-3.5 text-[#69BE28]" /> Loxone Silver Partner · Abidjan</p>
        </div>
        <p className="relative text-xs text-sidebar-muted">© {new Date().getFullYear()} E-LIFE Côte d’Ivoire · Treichville, Abidjan</p>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-8">
        <form onSubmit={onSubmit} className="w-full max-w-sm space-y-6">
          <img src={logo} alt="E-LIFE" className="w-44 lg:hidden" />
          <div>
            <h2 className="text-2xl font-semibold">Connexion</h2>
            <p className="mt-1 text-sm text-muted-foreground">Espace de gestion E-LIFE Côte d’Ivoire.</p>
          </div>
          {!isConfigured && (
            <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 size-4 shrink-0" />Supabase n’est pas configuré (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).</div>
          )}
          <Field label="Adresse email" htmlFor="email"><Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Mot de passe" htmlFor="password"><Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          {idle && !error && <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Vous avez été déconnecté après 5 minutes d’inactivité.</p>}
          {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button type="submit" variant="brand" className="w-full" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Se connecter</Button>
          <p className="text-center text-xs text-muted-foreground">Les comptes sont créés par le Co-Gérant. Inscriptions publiques désactivées.</p>
        </form>
      </div>
    </div>
  )
}
