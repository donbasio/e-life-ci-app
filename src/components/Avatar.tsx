import { cn } from '@/lib/utils'
import type { Profile } from '@/lib/types'

/** Photo de l'utilisateur, ou ses initiales sur sa couleur */
export function Avatar({ profile, className }: { profile: Pick<Profile, 'full_name' | 'email' | 'color' | 'avatar'> | null | undefined; className?: string }) {
  const initials = (profile?.full_name || profile?.email || '?').split(/\s+/).map((s) => s[0]).join('').slice(0, 2).toUpperCase()
  if (profile?.avatar) return <img src={profile.avatar} alt={profile.full_name} className={cn('size-8 shrink-0 rounded-full object-cover', className)} />
  return (
    <div className={cn('flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white', className)} style={{ backgroundColor: profile?.color ?? '#00546E' }}>
      {initials}
    </div>
  )
}
