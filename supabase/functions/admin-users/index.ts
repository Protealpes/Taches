// Gestion des utilisateurs réservée aux admins (création, mot de passe, activation).
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: userData, error: userErr } = await admin.auth.getUser(token)
  if (userErr || !userData.user) return json({ error: 'Non authentifié' }, 401)

  const { data: caller } = await admin.from('profiles').select('role, active').eq('id', userData.user.id).single()
  if (!caller || !caller.active || caller.role !== 'admin') return json({ error: 'Réservé aux administrateurs' }, 403)

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Requête invalide' }, 400)
  }

  const action = body.action
  if (action === 'create') {
    const email = String(body.email ?? '').trim().toLowerCase()
    const full_name = String(body.full_name ?? '').trim()
    const password = String(body.password ?? '')
    const role = body.role === 'admin' ? 'admin' : 'membre'
    if (!email.includes('@') || !full_name) return json({ error: 'Nom et email obligatoires' }, 400)
    if (password.length < 8) return json({ error: 'Mot de passe trop court (8 caractères minimum)' }, 400)
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name },
      app_metadata: { role, created_by_admin: true },
    })
    if (error) return json({ error: error.message.includes('already') ? 'Un compte existe déjà avec cet email' : error.message }, 400)
    return json({ id: data.user.id })
  }

  const userId = String(body.user_id ?? '')
  if (!userId) return json({ error: 'Utilisateur manquant' }, 400)

  if (action === 'set_password') {
    const password = String(body.password ?? '')
    if (password.length < 8) return json({ error: 'Mot de passe trop court (8 caractères minimum)' }, 400)
    const { error } = await admin.auth.admin.updateUserById(userId, { password })
    if (error) return json({ error: error.message }, 400)
    return json({ ok: true })
  }

  if (action === 'set_active') {
    if (userId === userData.user.id) return json({ error: 'Tu ne peux pas désactiver ton propre compte' }, 400)
    const active = body.active === true
    const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : '876000h' })
    if (error) return json({ error: error.message }, 400)
    const { error: e2 } = await admin.from('profiles').update({ active }).eq('id', userId)
    if (e2) return json({ error: e2.message }, 400)
    return json({ ok: true })
  }

  return json({ error: 'Action inconnue' }, 400)
})
