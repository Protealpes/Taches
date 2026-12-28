import { useCallback, useEffect, useMemo, useState } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Task } from '../lib/types'
import { useData } from '../lib/data'
import { useAuth } from '../lib/auth'
import { deleteTaskFiles } from '../lib/attachments'
import { ARCHIVE_AFTER_DAYS, formatDateTime, statusLabel } from '../lib/constants'
import { CategoryBadge, UrgentBadge } from '../components/ui'

/**
 * Corbeille (tâches supprimées) ou Archives (tâches terminées depuis plus de 14 jours).
 * Rien n'est effacé automatiquement : la suppression définitive se fait ici, à la main.
 */
export function TrashPage({ mode = 'trash' }: { mode?: 'trash' | 'archive' }) {
  const trash = mode === 'trash'
  const { profile } = useAuth()
  const { profileById, categoryById, restoreTask } = useData()
  const [items, setItems] = useState<Task[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    let q = supabase.from('tasks').select('*')
    if (trash) q = q.not('deleted_at', 'is', null).order('deleted_at', { ascending: false })
    else {
      const before = new Date(Date.now() - ARCHIVE_AFTER_DAYS * 86400000).toISOString()
      q = q.is('deleted_at', null).eq('status', 'termine').lt('completed_at', before).order('completed_at', { ascending: false })
    }
    const { data, error } = await q
    if (error) setError(error.message)
    else {
      setItems(data as Task[])
      setSelected((s) => new Set([...s].filter((id) => (data as Task[]).some((t) => t.id === id))))
    }
    setLoading(false)
  }, [trash])

  useEffect(() => {
    setLoading(true)
    setSelected(new Set())
    load()
    const ch = supabase.channel(`liste-${mode}`).on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, load).subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [load, mode])

  const canManage = (t: Task) => profile?.role === 'admin' || t.created_by === profile?.id
  const manageable = useMemo(() => items.filter(canManage), [items, profile]) // eslint-disable-line react-hooks/exhaustive-deps
  const allSelected = manageable.length > 0 && manageable.every((t) => selected.has(t.id))

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  async function purge(list: Task[], question: string) {
    if (!list.length || !confirm(`${question}\n\nCette action est irréversible : les tâches, leurs commentaires et leurs pièces jointes seront effacés.`)) return
    setBusy(true)
    setError(null)
    try {
      for (const t of list) await deleteTaskFiles(t.id)
      const { error } = await supabase.rpc('purge_tasks', { p_ids: list.map((t) => t.id) })
      if (error) throw error
      setItems((l) => l.filter((x) => !list.some((t) => t.id === x.id)))
      setSelected(new Set())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const chosen = manageable.filter((t) => selected.has(t.id))
  const noun = (n: number) => `${n} tâche${n > 1 ? 's' : ''}`

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-6 md:px-6 md:py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">{trash ? 'Corbeille' : 'Archives'}</h1>
            <p className="text-sm text-zinc-500">
              {trash
                ? 'Les tâches supprimées restent ici tant que tu ne les effaces pas.'
                : `Les tâches terminées depuis plus de ${ARCHIVE_AFTER_DAYS} jours. Elles restent ici tant que tu ne les effaces pas.`}
            </p>
          </div>
          {manageable.length > 0 && (
            <button
              className="btn-outline shrink-0 text-red-600 hover:border-red-300 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
              disabled={busy}
              onClick={() => purge(manageable, trash ? `Vider la corbeille (${noun(manageable.length)}) ?` : `Vider les archives (${noun(manageable.length)}) ?`)}
            >
              <Trash2 size={14} /> {trash ? 'Vider la corbeille' : 'Vider les archives'}
            </button>
          )}
        </div>
        {error && <p className="mb-4 text-sm text-red-600">{error}</p>}
        {loading ? (
          <p className="text-sm text-zinc-400">Chargement…</p>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 py-16 text-center text-sm text-zinc-400 dark:border-zinc-800">{trash ? 'La corbeille est vide.' : 'Aucune tâche archivée.'}</div>
        ) : (
          <>
            <div className="mb-2 flex min-h-9 items-center gap-3 px-3 sm:px-4 text-sm">
              <label className="flex cursor-pointer items-center gap-2 text-zinc-500">
                <input type="checkbox" className="size-4" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(manageable.map((t) => t.id)))} />
                Tout sélectionner
              </label>
              {chosen.length > 0 && (
                <button className="btn-primary ml-auto bg-red-600 py-1.5 text-xs hover:bg-red-700" disabled={busy} onClick={() => purge(chosen, `Supprimer définitivement ${noun(chosen.length)} ?`)}>
                  <Trash2 size={13} /> Supprimer définitivement ({chosen.length})
                </button>
              )}
            </div>
            <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
              {items.map((t) => (
                <li key={t.id} className={`flex items-center gap-3 px-3 py-3 sm:gap-4 sm:px-4 ${selected.has(t.id) ? 'bg-red-50/50 dark:bg-red-500/5' : ''}`}>
                  <input type="checkbox" className="size-4 shrink-0" disabled={!canManage(t)} checked={selected.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Sélectionner ${t.title}`} />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      {t.urgent && <UrgentBadge />}
                      <CategoryBadge category={t.category_id ? categoryById.get(t.category_id) : null} />
                      {trash && <span className="text-[11px] text-zinc-400">{statusLabel(t.status)}</span>}
                    </div>
                    <p className="line-clamp-2 text-sm font-medium break-words sm:line-clamp-1">{t.title}</p>
                    <p className="text-xs text-zinc-400">
                      {trash
                        ? `Supprimée ${t.deleted_by ? `par ${profileById.get(t.deleted_by)?.full_name ?? '—'} ` : ''}le ${formatDateTime(t.deleted_at!)}`
                        : `Terminée le ${formatDateTime(t.completed_at!)}${t.assignee_id ? ` · ${profileById.get(t.assignee_id)?.full_name ?? ''}` : ''}`}
                    </p>
                  </div>
                  {trash && canManage(t) && (
                    <button className="btn-outline shrink-0 py-1.5 text-xs" aria-label={`Restaurer ${t.title}`} onClick={async () => (await restoreTask(t.id)) && setItems((l) => l.filter((x) => x.id !== t.id))}>
                      <RotateCcw size={13} /> <span className="max-sm:hidden">Restaurer</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
