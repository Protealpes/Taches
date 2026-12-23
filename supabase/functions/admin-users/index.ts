// Gestion des utilisateurs réservée aux admins (création, nom, mot de passe, lien de réinitialisation, activation).
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })


const APP_URL = 'https://taches.protealpes.info'
const FROM = { email: 'noreply@protealpes.info', name: 'Tâches Protéalpes' }
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Email simple (MailerSend) : un titre, un paragraphe, un encadré optionnel et un bouton. */
async function sendMail(to: { email: string; name: string }, subject: string, intro: string, box: string | null, cta: { label: string; url: string }) {
  const token = Deno.env.get('MAILERSEND_API_TOKEN')
  if (!token) throw new Error('Envoi d’emails non configuré')
  const first = to.name.trim().split(/\s+/)[0]
  const font = "font-family:Inter,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#fafafa;${font}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px"><tr><td style="padding:0 4px 18px;font-size:14px;font-weight:600;color:#18181b">Tâches <span style="font-weight:400;color:#71717a">Protéalpes</span></td></tr>
<tr><td style="padding:32px;background:#fff;border:1px solid #e4e4e7;border-radius:14px">
<h1 style="margin:0 0 10px;font-size:21px;line-height:28px;font-weight:600;color:#18181b">${esc(subject)}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:24px;color:#52525b">Bonjour ${esc(first)},<br>${esc(intro)}</p>
${box ? `<p style="margin:0 0 22px;padding:14px 16px;background:#f4f4f5;border-radius:10px;font-family:ui-monospace,Menlo,monospace;font-size:15px;color:#18181b">${esc(box)}</p>` : ''}
<a href="${esc(cta.url)}" style="display:inline-block;padding:12px 20px;background:#18181b;border-radius:8px;font-size:14px;font-weight:600;color:#fff;text-decoration:none">${esc(cta.label)}</a>
</td></tr><tr><td style="padding:18px 4px 0;font-size:12px;line-height:19px;color:#71717a">Si tu n’es pas à l’origine de cette demande, préviens un administrateur.<br>Protéalpes · Email automatique, merci de ne pas y répondre.</td></tr></table>
</td></tr></table></body></html>`
  const text = `Bonjour ${first},\n${intro}\n${box ? `\n${box}\n` : ''}\n${cta.label} : ${cta.url}`
  const res = await fetch(Deno.env.get('MAILERSEND_API_URL') ?? 'https://api.mailersend.com/v1/email', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, text }),
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`Envoi de l’email impossible (${res.status})`)
}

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

  const { data: target } = await admin.from('profiles').select('full_name, email').eq('id', userId).single()
  if (!target) return json({ error: 'Utilisateur introuvable' }, 404)

  if (action === 'rename') {
    const full_name = String(body.full_name ?? '').trim()
    if (!full_name || full_name.length > 80) return json({ error: 'Nom invalide' }, 400)
    const { error } = await admin.from('profiles').update({ full_name }).eq('id', userId)
    if (error) return json({ error: error.message }, 400)
    await admin.auth.admin.updateUserById(userId, { user_metadata: { full_name } })
    return json({ ok: true })
  }

  if (action === 'set_password') {
    const password = String(body.password ?? '')
    if (password.length < 8) return json({ error: 'Mot de passe trop court (8 caractères minimum)' }, 400)
    const { error } = await admin.auth.admin.updateUserById(userId, { password })
    if (error) return json({ error: error.message }, 400)
    if (body.send_email === true) {
      try {
        await sendMail({ email: target.email, name: target.full_name }, 'Ton nouveau mot de passe', 'Un administrateur t’a attribué un nouveau mot de passe provisoire pour l’outil de tâches. Tu pourras le changer dans « Mon compte » après connexion.', password, { label: 'Se connecter', url: APP_URL })
      } catch (e) {
        return json({ ok: true, email_error: (e as Error).message })
      }
    }
    return json({ ok: true })
  }

  if (action === 'send_reset') {
    const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email: target.email })
    if (error || !data.properties?.hashed_token) return json({ error: error?.message ?? 'Lien impossible à créer' }, 400)
    const url = `${APP_URL}/nouveau-mot-de-passe?token_hash=${encodeURIComponent(data.properties.hashed_token)}`
    try {
      await sendMail({ email: target.email, name: target.full_name }, 'Choisis ton mot de passe', 'Clique sur le bouton ci-dessous pour choisir un nouveau mot de passe pour l’outil de tâches. Ce lien est valable 1 heure et ne sert qu’une fois.', null, { label: 'Choisir mon mot de passe', url })
    } catch (e) {
      return json({ error: (e as Error).message }, 502)
    }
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
