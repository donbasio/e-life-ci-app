import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

/** Déconnexion automatique après 5 minutes sans activité (avertissement 30 s avant) */
export const IDLE_LIMIT_MS = 5 * 60_000
const WARNING_MS = 30_000
// Dernière activité partagée entre les onglets du navigateur (même session Supabase)
const STORAGE_KEY = 'elife-last-activity'
export const LOGOUT_REASON_KEY = 'elife-logout-reason'
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const

function readLastActivity(fallback: number): number {
  try {
    const v = Number(localStorage.getItem(STORAGE_KEY))
    return Number.isFinite(v) && v > 0 ? Math.max(v, fallback) : fallback
  } catch {
    return fallback
  }
}

/**
 * signOut / loginPath : par défaut la session ADAS ; l'application Antidote passe
 * sa propre session (projet Supabase distinct) et son écran de connexion.
 */
export function IdleLogout({ signOut: signOutProp, loginPath = '/connexion' }: { signOut?: () => Promise<void>; loginPath?: string } = {}) {
  const auth = useAuth()
  const signOut = signOutProp ?? auth.signOut
  const navigate = useNavigate()
  const lastActivity = React.useRef(Date.now())
  const lastWrite = React.useRef(0)
  const loggingOut = React.useRef(false)
  const [secondsLeft, setSecondsLeft] = React.useState<number | null>(null)

  const markActivity = React.useCallback(() => {
    const now = Date.now()
    lastActivity.current = now
    if (now - lastWrite.current > 5_000) {
      lastWrite.current = now
      try {
        localStorage.setItem(STORAGE_KEY, String(now))
      } catch {
        /* stockage indisponible : le suivi reste local à cette fenêtre */
      }
    }
  }, [])

  React.useEffect(() => {
    // Nouvelle session : l'inactivité compte à partir de maintenant
    lastWrite.current = 0
    markActivity()
    const onActivity = () => markActivity()
    for (const e of ACTIVITY_EVENTS) window.addEventListener(e, onActivity, { passive: true, capture: true })

    const tick = window.setInterval(async () => {
      if (loggingOut.current) return
      const last = readLastActivity(lastActivity.current)
      const remaining = IDLE_LIMIT_MS - (Date.now() - last)
      if (remaining <= 0) {
        loggingOut.current = true
        setSecondsLeft(null)
        // Motif mémorisé avant la déconnexion : l'écran de connexion l'affiche ensuite
        try {
          sessionStorage.setItem(LOGOUT_REASON_KEY, 'inactivite')
        } catch {
          /* sans stockage, la déconnexion a lieu quand même, sans message */
        }
        await signOut()
        navigate(loginPath, { replace: true })
      } else if (remaining <= WARNING_MS) {
        setSecondsLeft(Math.ceil(remaining / 1000))
      } else {
        setSecondsLeft(null)
      }
    }, 1_000)

    return () => {
      for (const e of ACTIVITY_EVENTS) window.removeEventListener(e, onActivity, { capture: true })
      window.clearInterval(tick)
    }
  }, [markActivity, navigate, signOut, loginPath])

  return (
    <Dialog open={secondsLeft !== null} onOpenChange={(o) => !o && markActivity()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Clock className="size-5 text-brand" /> Session inactive</DialogTitle>
          <DialogDescription>
            Sans activité, vous serez déconnecté dans <span className="font-semibold text-foreground tabular-nums">{secondsLeft} s</span>.
            Enregistrez votre travail en cours.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="brand" onClick={markActivity} autoFocus>Rester connecté</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
