import * as React from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Check, KeyRound, Loader2, X } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { sb, toFrenchError } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Logo } from '@/components/Logo'

const RULES: [string, (p: string) => boolean][] = [
  ['10 caractères minimum', (p) => p.length >= 10],
  ['Une majuscule et une minuscule', (p) => /[A-Z]/.test(p) && /[a-z]/.test(p)],
  ['Un chiffre', (p) => /\d/.test(p)]
]

/** Première connexion (ou mot de passe réinitialisé) : nouveau mot de passe obligatoire */
export function ChangePasswordPage() {
  const { profile, refreshProfile, signOut } = useAuth()
  const navigate = useNavigate()
  const [pwd, setPwd] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [pending, setPending] = React.useState(false)
  if (profile && !profile.must_change_password) return <Navigate to="/" replace />
  const valid = RULES.every(([, ok]) => ok(pwd)) && pwd === confirm

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!valid) return
    setPending(true)
    try {
      const { error } = await sb.auth.updateUser({ password: pwd })
      if (error) throw new Error(error.message.includes('different from the old') ? 'Choisissez un mot de passe différent du mot de passe temporaire.' : toFrenchError(error))
      await refreshProfile()
      toast.success('Mot de passe enregistré. Bienvenue !')
      navigate('/', { replace: true })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="elife-scene relative isolate flex min-h-full items-center justify-center overflow-hidden p-6 text-white">
      <div className="elife-scene-grid pointer-events-none absolute inset-0 -z-10" />
      <form onSubmit={submit} className="elife-glass w-full max-w-md space-y-5 rounded-2xl p-7 sm:p-9" autoComplete="off">
        <Logo variant="dark" />
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><KeyRound className="size-6 text-brand" /> Nouveau mot de passe</h1>
          <p className="mt-1 text-sm text-[#8fa8b0]">Bonjour {profile?.full_name?.split(' ')[0]}, votre mot de passe actuel est temporaire. Choisissez votre mot de passe personnel pour continuer.</p>
        </div>
        <Field label="Nouveau mot de passe" htmlFor="pwd"><Input id="pwd" type="password" autoComplete="new-password" required value={pwd} onChange={(e) => setPwd(e.target.value)} /></Field>
        <ul className="space-y-1 text-xs">
          {RULES.map(([label, ok]) => (
            <li key={label} className={cn('flex items-center gap-1.5', ok(pwd) ? 'text-[#b5e39a]' : 'text-[#8fa8b0]')}>{ok(pwd) ? <Check className="size-3.5" /> : <X className="size-3.5" />}{label}</li>
          ))}
        </ul>
        <Field label="Confirmer le mot de passe" htmlFor="pwd2"><Input id="pwd2" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        {confirm && pwd !== confirm && <p className="text-sm text-red-300">Les deux mots de passe ne correspondent pas.</p>}
        <Button type="submit" variant="brand" size="lg" className="w-full" disabled={!valid || pending}>{pending && <Loader2 className="animate-spin" />} Enregistrer et continuer</Button>
        <button type="button" className="w-full text-center text-xs text-[#8fa8b0] hover:text-white" onClick={() => void signOut()}>Se déconnecter</button>
      </form>
    </div>
  )
}
