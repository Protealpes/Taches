// Envoie les emails en attente via l'API MailerSend. Appelée par la base (pg_net), jamais par le navigateur.
// L'API est utilisée car les Edge Functions Supabase bloquent le port SMTP 587.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { render, type Email } from './template.ts'

const FROM = { email: 'noreply@protealpes.info', name: 'Tâches Protéalpes' }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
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
  for (const row of (data ?? []) as (Email & { id: number; email: string })[]) {
    let problem: string | null = null
    try {
      const mail = render(row)
      const res = await fetch(api, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ from: FROM, to: [{ email: row.email, name: row.full_name || row.email }], ...mail }),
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
