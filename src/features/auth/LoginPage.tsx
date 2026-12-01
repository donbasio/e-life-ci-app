import * as React from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { isConfigured } from '@/lib/supabase'
import { LOGOUT_REASON_KEY } from '@/components/IdleLogout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Logo } from '@/components/Logo'
import { SmartHomeBackground } from '@/components/SmartHomeBackground'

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
    <div className="elife-scene relative isolate flex min-h-full flex-col overflow-hidden text-white">
      <div className="elife-scene-grid pointer-events-none absolute inset-0 -z-10" />
      <div aria-hidden className="elife-watermark pointer-events-none absolute left-1/2 top-[54%] -z-10 -translate-x-1/2 -translate-y-1/2">e-LIFE</div>
      <SmartHomeBackground className="absolute inset-0 -z-10 size-full" />

      <header className="flex items-center justify-between px-6 py-6 sm:px-10">
        <Logo variant="dark" size="lg" />
        <span className="hidden rounded-full border border-white/15 bg-white/[0.03] px-4 py-1.5 text-xs tracking-wide text-[#8fa8b0] sm:inline-flex">Treichville · Abidjan, Côte d’Ivoire</span>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 pb-10 sm:px-10">
        <div className="grid w-full max-w-6xl items-center gap-12 lg:grid-cols-[1.15fr_1fr]">
          <div className="elife-rise pointer-events-none relative hidden lg:block">
            <div aria-hidden className="absolute -inset-x-16 -inset-y-14 -z-10 rounded-[48px] bg-[radial-gradient(closest-side,rgba(6,19,24,.85),rgba(6,19,24,.55)_60%,transparent)] blur-xl" />
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.03] px-4 py-1.5 text-xs tracking-wide text-[#8fa8b0]">
              <span className="size-1.5 rounded-full bg-brand shadow-[0_0_10px_#e86c35]" /> Espace de gestion · Intégrateur domotique
            </span>
            <h1 className="mt-6 text-5xl font-semibold leading-[1.08] tracking-tight">
              La maison <span className="bg-gradient-to-r from-[#e86c35] to-[#f4a37a] bg-clip-text text-transparent">intelligente</span>,<br />gérée avec exigence.
            </h1>
            <p className="mt-5 max-w-lg text-lg text-[#8fa8b0]">Clients, installations Loxone, Home Assistant et Tuya, couverture Wi-Fi, vidéosurveillance, coffre-fort des accès chiffré, devis et factures.</p>
            <p className="mt-8 inline-flex items-center gap-2 rounded-full border border-[#69BE28]/30 bg-[#69BE28]/10 px-3 py-1 text-xs text-[#b5e39a]"><ShieldCheck className="size-3.5" /> Loxone Silver Partner</p>
          </div>

          <form onSubmit={onSubmit} className="elife-glass elife-rise mx-auto w-full max-w-md space-y-6 rounded-2xl p-7 sm:p-9" style={{ animationDelay: '120ms' }}>
            <div>
              <h2 className="text-2xl font-semibold">Connexion</h2>
              <p className="mt-1 text-sm text-[#8fa8b0]">Espace de gestion E-LIFE Côte d’Ivoire.</p>
            </div>
            {!isConfigured && (
              <div className="flex gap-2 rounded-lg border border-amber-300/30 bg-amber-400/10 p-3 text-sm text-amber-100"><AlertTriangle className="mt-0.5 size-4 shrink-0" />Supabase n’est pas configuré (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).</div>
            )}
            <Field label="Adresse email" htmlFor="email"><Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Mot de passe" htmlFor="password"><Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            {idle && !error && <p className="rounded-md border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-100">Vous avez été déconnecté après 5 minutes d’inactivité.</p>}
            {error && <p className="rounded-md border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}
            <Button type="submit" variant="brand" className="w-full shadow-[0_10px_30px_-10px_rgba(232,108,53,.8)]" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Se connecter</Button>
            <p className="text-center text-xs text-[#6f8a92]">Les comptes sont créés par le Co-Gérant. Inscriptions publiques désactivées.</p>
          </form>
        </div>
      </main>

      <footer className="pointer-events-none pb-6 text-center text-xs tracking-wide text-[#55717a]">© {new Date().getFullYear()} E-LIFE Côte d’Ivoire · Treichville, Abidjan</footer>
    </div>
  )
}
