// Gabarit commun à tous les emails de l'outil (tableaux + styles en ligne, pour les messageries).
export const APP_URL = 'https://taches.protealpes.info'
const LOGO_URL = 'https://fciapjipqccofznzspnk.supabase.co/functions/v1/send-emails/logo.png'

export interface Change {
  field: 'status' | 'waiting_on' | 'info_from' | 'assignee' | 'due_date' | 'urgent' | 'category' | 'title' | 'description'
  from?: string | null
  to?: string | boolean | null
}

export interface Payload {
  actor: string
  actor_color?: string | null
  title: string
  status: string
  urgent: boolean
  due_date?: string | null
  assignee?: string | null
  waiting_on?: string | null
  info_from?: string | null
  creator?: string | null
  category?: { name: string; color: string } | null
  changes?: Change[]
  comment?: string
  question?: string | null
  description?: string | null
  comment_at?: string
  days_late?: number
}

export type Kind = 'assigned' | 'waiting' | 'reply' | 'comment' | 'urgent' | 'change' | 'overdue' | 'deleted' | 'status'

export interface Email {
  kind: Kind
  task_id: string
  full_name: string
  payload: Payload
}

const STATUS: Record<string, { label: string; color: string }> = {
  a_faire: { label: 'À faire', color: '#a1a1aa' },
  en_cours: { label: 'En cours', color: '#3b82f6' },
  besoin_infos: { label: 'Besoin d’infos', color: '#8b5cf6' },
  en_attente: { label: 'En attente', color: '#f59e0b' },
  termine: { label: 'Terminé', color: '#10b981' },
}
const FONT = "font-family:Inter,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const hex = (c: string | null | undefined, fallback: string) => (/^#[0-9a-f]{3,8}$/i.test(c ?? '') ? c! : fallback)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const day = (d: string) => cap(new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }))
const moment = (d: string) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('')
const first = (n: string) => n.trim().split(/\s+/)[0] || ''

const table = (inner: string, style = '', attrs = '') =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" ${attrs} style="border-collapse:separate;${style}"><tbody>${inner}</tbody></table>`
const dot = (c: string, n = 7) => `<span style="display:inline-block;width:${n}px;height:${n}px;border-radius:50%;background:${c};margin-right:6px;vertical-align:middle"></span>`
const badge = (c: string, label: string, bg: string, fg: string, bd: string) =>
  `<span style="display:inline-block;margin-right:6px;padding:3px 8px;border-radius:6px;background:${bg};border:1px solid ${bd};font-size:12px;line-height:16px;font-weight:600;color:${fg}">${dot(c, 6)}${label}</span>`
const strong = (t: string) => `<strong style="font-weight:600;color:#18181b">${esc(t)}</strong>`

/** Description lisible dans un email : images remplacées, Markdown simple retiré, longueur limitée. */
export function plain(s: string, max = 800) {
  const t = s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, n) => `[image${n ? ` : ${n}` : ''}]`)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t
}

function statusText(p: Payload) {
  if (p.status === 'en_attente' && p.waiting_on) return `En attente de ${p.waiting_on}`
  if (p.status === 'besoin_infos' && p.info_from) return `Infos demandées à ${p.info_from}`
  return STATUS[p.status]?.label ?? p.status
}

function changeRow(c: Change): [string, string] {
  switch (c.field) {
    case 'status':
      return ['Statut', `${STATUS[c.from ?? '']?.label ?? '?'} → ${STATUS[String(c.to)]?.label ?? '?'}`]
    case 'waiting_on':
      return ['En attente de', String(c.to)]
    case 'info_from':
      return ['Infos demandées à', String(c.to)]
    case 'assignee':
      return ['Assignée à', c.to ? String(c.to) : 'Personne']
    case 'due_date':
      return ['Échéance', c.to ? day(String(c.to)) : 'Retirée']
    case 'urgent':
      return ['Priorité', c.to ? 'Urgente' : 'Normale']
    case 'category':
      return ['Catégorie', c.to ? String(c.to) : 'Aucune']
    case 'title':
      return ['Titre', String(c.to)]
    case 'description':
      return ['Description', 'Modifiée']
  }
}

/** Textes propres à chaque situation. */
function copy({ kind, payload: p }: Email) {
  const t = p.title
  const done = p.changes?.some((c) => c.field === 'status' && c.to === 'termine')
  const late = p.days_late === 1 ? 'd’un jour' : `de ${p.days_late} jours`
  switch (kind) {
    case 'assigned':
      return { subject: `Nouvelle tâche : ${t}`, h1: 'Une tâche t’a été assignée', say: [p.actor, ' t’a confié une nouvelle tâche.'], cta: 'Ouvrir la tâche', why: 'cette tâche t’est assignée' }
    case 'waiting':
      if (p.status === 'besoin_infos')
        return { subject: `Infos demandées : ${t}`, h1: 'On a besoin d’infos de ta part', say: [p.actor, p.question ? ' te pose une question pour pouvoir avancer.' : ' a besoin d’infos de ta part pour pouvoir avancer.'], cta: 'Répondre sur la tâche', why: 'des infos te sont demandées sur cette tâche' }
      return { subject: `On attend ta réponse : ${t}`, h1: 'Une tâche attend ta réponse', say: [p.actor, ' a besoin de toi pour pouvoir avancer.'], cta: 'Répondre sur la tâche', why: 'cette tâche est en attente de toi' }
    case 'reply':
      return { subject: `${p.actor} a répondu : ${t}`, h1: 'Tu as une réponse', say: [p.actor, ' a répondu sur cette tâche.'], cta: 'Voir la réponse', why: 'tu participes à cette tâche' }
    case 'comment':
      return { subject: `${p.actor} a commenté : ${t}`, h1: 'Nouveau commentaire', say: [p.actor, ' a commenté une de tes tâches.'], cta: 'Voir le commentaire', why: 'tu participes à cette tâche' }
    case 'urgent':
      return { subject: `Tâche passée en urgent : ${t}`, h1: 'Une tâche est devenue urgente', say: [p.actor, ' a marqué cette tâche comme urgente.'], cta: 'Ouvrir la tâche', why: 'tu participes à cette tâche' }
    case 'change':
      return done
        ? { subject: `Tâche terminée : ${t}`, h1: 'Une tâche est terminée', say: [p.actor, ' a terminé cette tâche.'], cta: 'Ouvrir la tâche', why: 'tu participes à cette tâche' }
        : { subject: `Tâche modifiée : ${t}`, h1: 'Une tâche a été modifiée', say: [p.actor, ' a modifié cette tâche.'], cta: 'Ouvrir la tâche', why: 'tu participes à cette tâche' }
    case 'overdue':
      return { subject: `En retard : ${t}`, h1: 'Une tâche est en retard', say: ['', `l’échéance est dépassée ${late}. Termine la tâche ou choisis une nouvelle date.`], cta: 'Ouvrir la tâche', why: 'tu participes à cette tâche' }
    case 'status': {
      const by = p.actor
      switch (p.status) {
        case 'en_cours':
          return { subject: `Ta tâche est en cours : ${t}`, h1: 'Ta tâche est en cours de traitement', say: [by, ' a commencé à traiter ta tâche.'], cta: 'Suivre la tâche', why: 'tu as créé cette tâche' }
        case 'termine':
          return { subject: `Ta tâche est terminée : ${t}`, h1: 'Ta tâche est terminée', say: [by, ' a terminé ta tâche.'], cta: 'Voir la tâche', why: 'tu as créé cette tâche' }
        case 'en_attente':
          return { subject: `Ta tâche est en attente : ${t}`, h1: 'Ta tâche est en attente', say: [by, p.waiting_on ? ` attend un retour de ${p.waiting_on}.` : ' a mis ta tâche en attente.'], cta: 'Suivre la tâche', why: 'tu as créé cette tâche' }
        case 'besoin_infos':
          return { subject: `Infos demandées sur ta tâche : ${t}`, h1: 'Des infos sont demandées', say: [by, p.info_from ? ` a besoin d’infos de ${p.info_from} pour avancer.` : ' a besoin d’infos pour avancer.'], cta: 'Suivre la tâche', why: 'tu as créé cette tâche' }
        default:
          return { subject: `Ta tâche a changé de statut : ${t}`, h1: 'Ta tâche a changé de statut', say: [by, ' a changé le statut de ta tâche.'], cta: 'Suivre la tâche', why: 'tu as créé cette tâche' }
      }
    }
    case 'deleted':
      return { subject: `Tâche supprimée : ${t}`, h1: 'Une tâche a été supprimée', say: [p.actor, ' a supprimé cette tâche.'], cta: 'Ouvrir le tableau', why: 'tu participais à cette tâche' }
  }
}

export function render(e: Email) {
  const p = e.payload
  const c = copy(e)
  const url = e.kind === 'deleted' ? APP_URL : `${APP_URL}/?tache=${encodeURIComponent(e.task_id)}`
  const hello = e.full_name.trim() ? `Bonjour ${first(e.full_name)},` : 'Bonjour,'
  const forced = p.urgent || p.changes?.some((x) => x.field === 'urgent')
  const why = `Tu reçois cet email car ${c.why}. ${forced ? 'Les emails des tâches urgentes sont toujours envoyés.' : 'Tu peux régler tes notifications dans « Mon compte ».'}`

  const rows: [string, string, string][] = []
  const changes = (p.changes ?? []).map(changeRow)
  for (const [k, v] of changes) rows.push([k, esc(v), v])
  const has = (k: string) => changes.some(([x]) => x === k)
  if (!has('Statut') && !has('En attente de') && !has('Infos demandées à')) rows.push(['Statut', dot(STATUS[p.status]?.color ?? '#a1a1aa') + esc(statusText(p)), statusText(p)])
  if (p.due_date && !has('Échéance')) {
    const d = day(p.due_date)
    rows.push(['Échéance', e.kind === 'overdue' ? `<span style="font-weight:600;color:#c81e1e">${esc(d)}</span>` : esc(d), d])
  }
  if (e.kind === 'assigned' && p.creator) rows.push(['Créée par', esc(p.creator), p.creator])
  else if (p.assignee && !has('Assignée à')) rows.push(['Assignée à', esc(p.assignee), p.assignee])

  const badges =
    (p.urgent ? badge('#ef4444', 'Urgent', '#fef2f2', '#b91c1c', '#fecaca') : '') +
    (p.category ? badge(hex(p.category.color, '#64748b'), esc(p.category.name), '#f4f4f5', '#52525b', '#f4f4f5') : '')

  // Ce qui a été écrit : la question posée, puis la description quand elle aide à comprendre sans ouvrir la tâche.
  const asked = p.status === 'besoin_infos' && p.question ? p.question : ''
  const descChanged = p.changes?.some((x) => x.field === 'description')
  const showDesc =
    !!p.description &&
    !p.comment &&
    (descChanged || ['assigned', 'waiting', 'urgent'].includes(e.kind) || (p.status === 'besoin_infos' && ['status', 'change'].includes(e.kind)))
  const desc = showDesc ? plain(p.description!) : ''
  const note = (label: string, body: string, bg: string, bd: string, fg: string) =>
    table(
      `<tr><td style="padding:16px 18px;background:${bg};border:1px solid ${bd};border-radius:10px"><p style="margin:0 0 6px;font-size:12px;line-height:18px;font-weight:600;letter-spacing:0.3px;text-transform:uppercase;color:${fg}">${label}</p><p style="margin:0;font-size:14px;line-height:22px;color:#3f3f46;word-break:break-word">${esc(body).replace(/\r?\n/g, '<br>')}</p></td></tr>`,
      'width:100%;margin:0 0 16px',
      'width="100%"',
    )
  const written =
    (asked ? note('Ce qui est demandé', asked, '#fff7ed', '#fed7aa', '#c2410c') : '') +
    (desc ? note(descChanged ? 'Nouvelle description' : 'Description', desc, '#fafafa', '#e4e4e7', '#71717a') : '')
  const quote = p.comment
    ? table(
        `<tr><td style="padding:16px 18px;background:#f4f4f5;border-radius:10px">${table(
          `<tr><td align="center" style="width:26px;height:26px;border-radius:13px;background:${hex(p.actor_color, '#4f46e5')};font-size:11px;font-weight:600;color:#ffffff">${esc(initials(p.actor))}</td><td style="padding-left:10px;font-size:13px;line-height:20px;color:#63636b">${strong(p.actor)}${p.comment_at ? ` · ${esc(moment(p.comment_at))}` : ''}</td></tr>`,
          'margin:0 0 8px',
        )}<p style="margin:0;font-size:14px;line-height:22px;color:#3f3f46;word-break:break-word">${esc(p.comment).replace(/\r?\n/g, '<br>')}</p></td></tr>`,
        'width:100%;margin:0 0 16px',
        'width="100%"',
      )
    : ''

  const card = table(
    `<tr><td style="padding:18px 20px;border:1px solid ${p.urgent ? '#fecaca' : '#e4e4e7'};border-radius:10px;background:#ffffff">${badges ? `<div style="margin:0 0 10px">${badges}</div>` : ''}<p style="margin:0 0 14px;font-size:16px;line-height:23px;font-weight:600;color:#18181b;word-break:break-word">${esc(p.title)}</p>${table(
      rows
        .map(([k, v]) => `<tr><td valign="top" style="width:104px;padding:4px 0;font-size:13px;line-height:20px;color:#71717a">${k}</td><td style="padding:4px 0;font-size:13px;line-height:20px;font-weight:500;color:#27272a">${v}</td></tr>`)
        .join(''),
      'width:100%',
      'width="100%"',
    )}</td></tr>`,
    'width:100%;margin:0 0 24px',
    'width="100%"',
  )

  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(c.h1)}</title>
<style>@media (max-width:600px){.out{padding:24px 12px 32px!important}.box{padding:24px 20px!important}.cta{width:100%!important}}</style>
</head>
<body style="margin:0;padding:0;background:#fafafa;${FONT}">
<div style="display:none;max-height:0;overflow:hidden">${esc(c.say.join(''))} ${esc(p.title)}</div>
${table(
  `<tr><td class="out" align="center" style="padding:40px 24px 44px;background:#fafafa;${FONT}">${table(
    `<tr><td style="padding:0 4px 20px">${table(
      `<tr><td><img src="${LOGO_URL}" width="28" height="28" alt="" style="display:block;border:0"></td><td style="padding-left:10px;font-size:14px;font-weight:600;color:#18181b">Tâches <span style="font-weight:400;color:#71717a">Protéalpes</span></td></tr>`,
    )}</td></tr>
<tr><td class="box" style="padding:36px;background:#ffffff;border:1px solid #e4e4e7;border-radius:14px">
<h1 style="margin:0 0 10px;font-size:22px;line-height:29px;font-weight:600;letter-spacing:-0.3px;color:#18181b">${esc(c.h1)}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:24px;color:#52525b">${esc(hello)} ${c.say[0] ? strong(c.say[0]) : ''}${esc(c.say[1])}</p>
${written}${quote}${card}
${table(`<tr><td align="center" bgcolor="#18181b" style="border-radius:8px;background:#18181b"><a href="${esc(url)}" style="display:block;padding:13px 22px;font-size:14px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none">${c.cta}</a></td></tr>`, '', 'class="cta"')}
</td></tr>
<tr><td style="padding:20px 4px 0;font-size:12px;line-height:19px;color:#6b6b74">${why}<br>Protéalpes · Email automatique, merci de ne pas y répondre.</td></tr>`,
    'width:100%;max-width:560px;text-align:left',
    'width="560"',
  )}</td></tr>`,
  'width:100%',
  'width="100%"',
)}
</body>
</html>`

  const text = [
    c.h1,
    '',
    `${hello} ${c.say.join('')}`,
    ...(p.comment ? ['', `« ${p.comment} »`] : []),
    ...(asked ? ['', `Ce qui est demandé : ${asked}`] : []),
    ...(desc ? ['', `${descChanged ? 'Nouvelle description' : 'Description'} :`, desc] : []),
    '',
    `${p.title}${p.urgent ? ' (urgent)' : ''}`,
    ...rows.map(([k, , v]) => `${k} : ${v}`),
    '',
    `${c.cta} : ${url}`,
    '',
    why,
  ].join('\n')

  const subject = `${p.urgent ? 'Urgent · ' : ''}${c.subject}`.replace(/\s+/g, ' ').slice(0, 200)
  return { subject, html, text }
}
