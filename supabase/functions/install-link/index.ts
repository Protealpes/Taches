// Envoie par email le lien personnel d'installation du bouton « Nouvelle tâche » sur le téléphone.
// Demandé depuis la page de connexion (sans session) : la réponse est la même que le compte existe ou non.
// À déployer avec --no-verify-jwt.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const APP_URL = 'https://taches.protealpes.info'
const FROM = { email: 'noreply@protealpes.info', name: 'Tâches Protéalpes' }
/** Délai minimum entre deux envois au même compte. */
const WAIT_MS = 2 * 60_000
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

async function sendMail(to: { email: string; name: string }, url: string) {
  const token = Deno.env.get('MAILERSEND_API_TOKEN')
  if (!token) throw new Error('Envoi d’emails non configuré')
  const subject = 'Installe le bouton « Nouvelle tâche » sur ton téléphone'
  const first = to.name.trim().split(/\s+/)[0]
  const intro = 'Ouvre cet email sur ton téléphone et clique sur le bouton. Tu seras connecté, puis guidé pour ajouter le bouton à ton écran d’accueil. Ensuite, tu appuies, tu parles et la tâche est créée.'
  const note = 'Ce lien te connecte à ton compte : ne le transfère pas. Il est valable 1 heure et ne sert qu’une fois.'
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#fafafa;font-family:Inter,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px"><tr><td style="padding:0 4px 18px;font-size:14px;font-weight:600;color:#18181b">Tâches <span style="font-weight:400;color:#71717a">Protéalpes</span></td></tr>
<tr><td style="padding:32px;background:#fff;border:1px solid #e4e4e7;border-radius:14px">
<h1 style="margin:0 0 10px;font-size:21px;line-height:28px;font-weight:600;color:#18181b">Une tâche en parlant, depuis ton téléphone</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#52525b">Bonjour ${esc(first)},<br>${esc(intro)}</p>
<p style="margin:0 0 22px;padding:12px 16px;background:#f4f4f5;border-radius:10px;font-size:14px;color:#52525b">Ton identifiant : <strong style="color:#18181b">${esc(to.email)}</strong></p>
<a href="${esc(url)}" style="display:inline-block;padding:12px 20px;background:#18181b;border-radius:8px;font-size:14px;font-weight:600;color:#fff;text-decoration:none">Installer le bouton</a>
</td></tr><tr><td style="padding:18px 4px 0;font-size:12px;line-height:19px;color:#71717a">${esc(note)}<br>Si tu n’as rien demandé, ignore cet email.<br>Protéalpes · Email automatique, merci de ne pas y répondre.</td></tr></table>
</td></tr></table></body></html>`
  const text = `Bonjour ${first},\n${intro}\n\nTon identifiant : ${to.email}\n\nInstaller le bouton : ${url}\n\n${note}\nSi tu n’as rien demandé, ignore cet email.`
  const res = await fetch(Deno.env.get('MAILERSEND_API_URL') ?? 'https://api.mailersend.com/v1/email', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, text }),
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`MailerSend ${res.status}`)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)

  let email: string
  try {
    email = String((await req.json()).email ?? '').trim().toLowerCase()
  } catch {
    return json({ error: 'Requête invalide' }, 400)
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return json({ error: 'Adresse email invalide' }, 400)

  // Même réponse dans tous les cas : ne révèle pas si un compte existe.
  const done = json({ ok: true })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const { data: profile } = await admin.from('profiles').select('id, full_name, email').eq('email', email).eq('active', true).maybeSingle()
    if (!profile) return done
    const { data: account } = await admin.auth.admin.getUserById(profile.id)
    const last = account.user?.recovery_sent_at
    if (last && Date.now() - new Date(last).getTime() < WAIT_MS) return done

    const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: profile.email })
    if (error || !data.properties?.hashed_token) throw new Error(error?.message ?? 'lien absent')
    await sendMail({ email: profile.email, name: profile.full_name }, `${APP_URL}/installer?token_hash=${encodeURIComponent(data.properties.hashed_token)}`)
  } catch (e) {
    console.error('Lien d’installation non envoyé', (e as Error).message)
  }
  return done
})
