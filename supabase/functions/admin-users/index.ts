// Edge Function « admin-users » — projet E-LIFE APP.
// Gestion des comptes par le Gérant depuis l'application (inscriptions publiques désactivées).
// La clé service_role reste côté serveur ; l'appelant doit être un gérant (admin) actif.
import { createClient } from 'npm:@supabase/supabase-js@2'

type Role = 'admin' | 'integrateur' | 'commercial' | 'electricien' | 'technicien_reseau'
const ROLES: Role[] = ['admin', 'integrateur', 'commercial', 'electricien', 'technicien_reseau']
// Prestataires de terrain : jamais d'accès au coffre-fort
const FIELD: Role[] = ['electricien', 'technicien_reseau']

type Body =
  | { action: 'create'; email: string; password: string; full_name: string; role: Role; phone?: string; vault_access?: boolean; temporary?: boolean }
  | { action: 'update'; user_id: string; full_name?: string; role?: Role; phone?: string; color?: string; vault_access?: boolean }
  | { action: 'set_active'; user_id: string; is_active: boolean }
  | { action: 'reset_password'; user_id: string; password: string; temporary?: boolean }

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  })

  const token = req.headers.get('Authorization')?.replace('Bearer ', '')
  if (!token) return json(401, { error: 'Non authentifié' })
  const { data: caller, error: callerErr } = await admin.auth.getUser(token)
  if (callerErr || !caller.user) return json(401, { error: 'Session invalide' })

  const { data: callerProfile } = await admin.from('profiles').select('role, is_active').eq('id', caller.user.id).single()
  if (!callerProfile?.is_active || callerProfile.role !== 'admin') {
    return json(403, { error: 'Réservé au Co-Gérant / administrateur' })
  }

  let body: Body
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'Corps de requête invalide' })
  }

  const audit = (action: string, entityId: string, summary: string, changes: unknown) =>
    admin.from('audit_log').insert({ actor_id: caller.user.id, action, entity: 'auth.users', entity_id: entityId, summary, changes })

  try {
    switch (body.action) {
      case 'create': {
        if (!ROLES.includes(body.role)) return json(400, { error: 'Rôle invalide' })
        if (!body.password || body.password.length < 10) {
          return json(400, { error: 'Le mot de passe doit contenir au moins 10 caractères' })
        }
        const { data, error } = await admin.auth.admin.createUser({
          email: body.email.trim().toLowerCase(),
          password: body.password,
          email_confirm: true,
          user_metadata: { full_name: body.full_name },
          app_metadata: { role: body.role }
        })
        if (error) return json(400, { error: error.message })
        // Le profil est créé par trigger avant l'écriture de app_metadata : on fixe le rôle explicitement
        const patch: Record<string, unknown> = { role: body.role, full_name: body.full_name }
        if (FIELD.includes(body.role)) patch.vault_access = false
        if (body.phone) patch.phone = body.phone
        if (body.vault_access !== undefined) patch.vault_access = !FIELD.includes(body.role) && body.vault_access
        // Mot de passe temporaire : changement obligatoire à la première connexion (par défaut)
        patch.must_change_password = body.temporary !== false
        const { error: pErr } = await admin.from('profiles').update(patch).eq('id', data.user.id)
        if (pErr) return json(400, { error: pErr.message })
        await audit('USER_CREATE', data.user.id, body.email, { role: body.role, full_name: body.full_name })
        return json(200, { user_id: data.user.id })
      }

      case 'update': {
        if (body.role && !ROLES.includes(body.role)) return json(400, { error: 'Rôle invalide' })
        if (body.user_id === caller.user.id && body.role && body.role !== 'admin') {
          return json(400, { error: 'Vous ne pouvez pas retirer votre propre rôle de Co-Gérant' })
        }
        const patch: Record<string, unknown> = {}
        for (const k of ['full_name', 'role', 'phone', 'color', 'vault_access'] as const) if (body[k] !== undefined) patch[k] = body[k]
        if (FIELD.includes(patch.role as Role)) patch.vault_access = false   // jamais d'accès au coffre-fort
        const { error } = await admin.from('profiles').update(patch).eq('id', body.user_id)
        if (error) return json(400, { error: error.message })
        if (body.role) await admin.auth.admin.updateUserById(body.user_id, { app_metadata: { role: body.role } })
        await audit('USER_UPDATE', body.user_id, body.full_name ?? '', patch)
        return json(200, { ok: true })
      }

      case 'set_active': {
        if (body.user_id === caller.user.id) return json(400, { error: 'Vous ne pouvez pas désactiver votre propre compte' })
        const { error } = await admin.auth.admin.updateUserById(body.user_id, {
          ban_duration: body.is_active ? 'none' : '876000h'
        })
        if (error) return json(400, { error: error.message })
        await admin.from('profiles').update({ is_active: body.is_active }).eq('id', body.user_id)
        await audit(body.is_active ? 'USER_ENABLE' : 'USER_DISABLE', body.user_id, '', { is_active: body.is_active })
        return json(200, { ok: true })
      }

      case 'reset_password': {
        if (!body.password || body.password.length < 10) {
          return json(400, { error: 'Le mot de passe doit contenir au moins 10 caractères' })
        }
        const { error } = await admin.auth.admin.updateUserById(body.user_id, { password: body.password })
        if (error) return json(400, { error: error.message })
        // après le changement (qui lève l'obligation) : nouveau mot de passe temporaire par défaut
        await admin.from('profiles').update({ must_change_password: body.temporary !== false }).eq('id', body.user_id)
        await audit('USER_RESET_PASSWORD', body.user_id, '', null)
        return json(200, { ok: true })
      }

      default:
        return json(400, { error: 'Action inconnue' })
    }
  } catch (e) {
    return json(500, { error: (e as Error).message })
  }
})
