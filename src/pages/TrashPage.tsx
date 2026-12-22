import { useCallback, useEffect, useState } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Task } from '../lib/types'
import { useData } from '../lib/data'
import { useAuth } from '../lib/auth'
import { deleteTaskFiles } from '../lib/attachments'
import { formatDateTime, statusLabel } from '../lib/constants'
import { CategoryBadge, UrgentBadge } from '../components/ui'

const RETENTION_DAYS = 30

export function TrashPage() {
  const { profile } = useAuth()
  const { profileById, categoryById, restoreTask } = useData()
  const [items, setItems] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('tasks').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false })
    if (error) setError(error.message)
    else setItems(data as Task[])
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
    const ch = supabase.channel('trash').on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, load).subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [load])

  const canManage = (t: Task) => profile?.role === 'admin' || t.created_by === profile?.id
  const daysLeft = (t: Task) => Math.max(0, RETENTION_DAYS - Math.floor((Date.now() - new Date(t.deleted_at!).getTime()) / 86400000))

  async function purge(t: Task) {
    if (!confirm(`Supprimer définitivement « ${t.title} » ? Cette action est irréversible.`)) return
    await deleteTaskFiles(t.id)
    const { error } = await supabase.from('tasks').delete().eq('id', t.id)
    if (error) setError(error.message)
    else setItems((l) => l.filter((x) => x.id !== t.id))
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-lg font-semibold tracking-tight">Corbeille</h1>
        <p className="mb-6 text-sm text-zinc-500">Les tâches supprimées restent ici {RETENTION_DAYS} jours, puis sont effacées automatiquement.</p>
        {error && <p className="mb-4 text-sm text-red-600">{error}</p>}
        {loading ? (
          <p className="text-sm text-zinc-400">Chargement…</p>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 py-16 text-center text-sm text-zinc-400 dark:border-zinc-800">La corbeille est vide.</div>
        ) : (
          <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {items.map((t) => (
              <li key={t.id} className="flex items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    {t.urgent && <UrgentBadge />}
                    <CategoryBadge category={t.category_id ? categoryById.get(t.category_id) : null} />
                    <span className="text-[11px] text-zinc-400">{statusLabel(t.status)}</span>
                  </div>
                  <p className="truncate text-sm font-medium">{t.title}</p>
                  <p className="text-xs text-zinc-400">
                    Supprimée {t.deleted_by ? `par ${profileById.get(t.deleted_by)?.full_name ?? '—'} ` : ''}le {formatDateTime(t.deleted_at!)} · effacée dans {daysLeft(t)} j
                  </p>
                </div>
                {canManage(t) && (
                  <>
                    <button className="btn-outline py-1.5 text-xs" onClick={async () => (await restoreTask(t.id)) && setItems((l) => l.filter((x) => x.id !== t.id))}>
                      <RotateCcw size={13} /> Restaurer
                    </button>
                    <button className="btn-ghost p-1.5 hover:text-red-600" title="Supprimer définitivement" onClick={() => purge(t)}>
                      <Trash2 size={15} />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
