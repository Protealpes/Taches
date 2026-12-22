import type { Status } from './types'

export const STATUSES: { id: Status; label: string; dot: string }[] = [
  { id: 'a_faire', label: 'À faire', dot: 'bg-zinc-400' },
  { id: 'en_cours', label: 'En cours', dot: 'bg-blue-500' },
  { id: 'besoin_infos', label: "Besoin d'infos", dot: 'bg-violet-500' },
  { id: 'en_attente', label: 'En attente', dot: 'bg-amber-500' },
  { id: 'termine', label: 'Terminé', dot: 'bg-emerald-500' },
]

export const statusLabel = (s: string) => STATUSES.find((x) => x.id === s)?.label ?? s

export const ARCHIVE_AFTER_DAYS = 14

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

export function formatDate(d: string) {
  return new Date(d + (d.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

export function formatDateTime(d: string) {
  return new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function isOverdue(due: string | null, status: Status) {
  if (!due || status === 'termine') return false
  const today = new Date().toISOString().slice(0, 10)
  return due < today
}
