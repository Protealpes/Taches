// Envoie les emails en attente via l'API MailerSend. Appelée par la base (pg_net), jamais par le navigateur.
// L'API est utilisée car les Edge Functions Supabase bloquent le port SMTP 587.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { render, type Email } from './template.ts'

const FROM = { email: 'noreply@protealpes.info', name: 'Tâches Protéalpes' }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// Logo des emails (PNG 84×84, affiché en 28×28), servi ici pour ne pas dépendre de la mise en ligne du site.
const LOGO = Uint8Array.from(atob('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'), (c) => c.charCodeAt(0))

Deno.serve(async (req) => {
  if (req.method === 'GET' && new URL(req.url).pathname.endsWith('/logo.png'))
    return new Response(LOGO, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' } })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)
  const secret = req.headers.get('x-send-secret')
  if (!secret) return json({ error: 'Non autorisé' }, 401)

  // Sans clé, on ne réserve rien : les emails restent en attente jusqu'à la configuration.
  const token = Deno.env.get('MAILERSEND_API_TOKEN')
  if (!token) return json({ error: 'MAILERSEND_API_TOKEN manquant' }, 503)
  const api = Deno.env.get('MAILERSEND_API_URL') ?? 'https://api.mailersend.com/v1/email'

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data, error } = await db.rpc('claim_emails', { p_secret: secret })
  if (error) return json({ error: error.code === '42501' ? 'Non autorisé' : 'Lecture de la file impossible' }, error.code === '42501' ? 401 : 500)

  let sent = 0
  let failed = 0
  for (const row of (data ?? []) as (Email & { id: number; email: string; backup_email?: string | null })[]) {
    let problem: string | null = null
    try {
      const mail = render(row)
      const res = await fetch(api, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ from: FROM, to: [
          { email: row.email, name: row.full_name || row.email },
          // adresse de secours (tâches urgentes seulement, choisi par la base)
          ...(row.backup_email ? [{ email: row.backup_email, name: row.full_name || row.backup_email }] : []),
        ], ...mail }),
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) problem = `MailerSend ${res.status} : ${(await res.text()).slice(0, 300)}`
    } catch (e) {
      problem = String(e)
    }
    if (problem) {
      failed++
      console.error(`email ${row.id} : ${problem}`)
    } else sent++
    const { error: e2 } = await db.rpc('finish_email', { p_secret: secret, p_id: row.id, p_error: problem })
    if (e2) console.error(`email ${row.id} : résultat non enregistré`)
  }
  return json({ sent, failed })
})
