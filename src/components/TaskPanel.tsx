import { useEffect, useState } from 'react'
import { CheckCircle2, RotateCcw, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Activity, Comment, Status, Task } from '../lib/types'
import { STATUSES, formatDateTime, statusLabel } from '../lib/constants'
import { useData } from '../lib/data'
import { useAuth } from '../lib/auth'
import { Avatar, CategorySelect, PersonSelect, Toggle, UrgentBadge } from './ui'

type Entry = { type: 'comment'; at: string; c: Comment } | { type: 'activity'; at: string; a: Activity }

export function TaskPanel({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const { tasks, profiles, categories, profileById, categoryById, updateTask, deleteTask } = useData()
  const { profile } = useAuth()
  const task = tasks.find((t) => t.id === taskId)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [comments, setComments] = useState<Comment[]>([])
  const [activity, setActivity] = useState<Activity[]>([])
  const [newComment, setNewComment] = useState('')
  const [askWaiting, setAskWaiting] = useState(false)

  useEffect(() => {
    if (task) {
      setTitle(task.title)
      setDescription(task.description)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, task?.title, task?.description])

  useEffect(() => {
    let alive = true
    async function load() {
      const [c, a] = await Promise.all([
        supabase.from('task_comments').select('*').eq('task_id', taskId).order('created_at'),
        supabase.from('task_activity').select('*').eq('task_id', taskId).order('created_at'),
      ])
      if (!alive) return
      if (c.data) setComments(c.data as Comment[])
      if (a.data) setActivity(a.data as Activity[])
    }
    load()
    const ch = supabase
      .channel(`task:${taskId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_comments', filter: `task_id=eq.${taskId}` }, load)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tasks', filter: `id=eq.${taskId}` }, load)
      .subscribe()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target as HTMLElement).closest('input,textarea,select')) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      alive = false
      supabase.removeChannel(ch)
      window.removeEventListener('keydown', onKey)
    }
  }, [taskId, onClose])

  if (!task) return null
  const canDelete = profile?.role === 'admin' || task.created_by === profile?.id
  const save = (patch: Partial<Task>) => updateTask(task.id, patch)

  function changeStatus(s: Status) {
    if (s === 'en_attente' && !task!.waiting_on_id) {
      setAskWaiting(true)
      return
    }
    setAskWaiting(false)
    save({ status: s })
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault()
    const body = newComment.trim()
    if (!body) return
    const { data, error } = await supabase.from('task_comments').insert({ task_id: task!.id, body, author_id: profile?.id }).select().single()
    if (!error && data) {
      setComments((l) => (l.some((c) => c.id === data.id) ? l : [...l, data as Comment]))
      setNewComment('')
    }
  }

  const describe = (a: Activity) => {
    const who = (id: string | null) => (id ? profileById.get(id)?.full_name ?? 'quelqu’un' : 'personne')
    switch (a.kind) {
      case 'created':
        return 'a créé la tâche'
      case 'status':
        return `a déplacé de « ${statusLabel(a.from_value ?? '')} » vers « ${statusLabel(a.to_value ?? '')} »`
      case 'assignee':
        return `a assigné à ${who(a.to_value)}`
      case 'waiting_on':
        return `attend le retour de ${who(a.to_value)}`
      case 'urgent':
        return a.to_value === 'true' ? 'a marqué comme urgente' : 'a retiré le badge urgent'
      case 'due_date':
        return a.to_value ? `a fixé l’échéance au ${new Date(a.to_value).toLocaleDateString('fr-FR')}` : 'a retiré l’échéance'
      case 'category':
        return `a changé la catégorie en ${a.to_value ? categoryById.get(a.to_value)?.name ?? '?' : 'aucune'}`
      case 'title':
        return 'a renommé la tâche'
      default:
        return a.kind
    }
  }

  const timeline: Entry[] = [
    ...comments.map((c) => ({ type: 'comment' as const, at: c.created_at, c })),
    ...activity.map((a) => ({ type: 'activity' as const, at: a.created_at, a })),
  ].sort((x, y) => x.at.localeCompare(y.at))

  const done = task.status === 'termine'

  return (
    <div className="fixed inset-0 z-30 flex justify-end bg-zinc-950/20" onMouseDown={onClose}>
      <aside
        className="flex h-full w-full max-w-xl flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-zinc-100 px-5 py-3 dark:border-zinc-800">
          {done ? (
            <button className="btn-outline py-1.5" onClick={() => save({ status: 'a_faire' })}>
              <RotateCcw size={14} /> Rouvrir
            </button>
          ) : (
            <button className="btn-outline py-1.5" onClick={() => save({ status: 'termine' })}>
              <CheckCircle2 size={14} className="text-emerald-600" /> Marquer comme terminée
            </button>
          )}
          {task.urgent && !done && <UrgentBadge />}
          <div className="ml-auto flex gap-1">
            {canDelete && (
              <button
                className="btn-ghost p-1.5 hover:text-red-600"
                title="Supprimer"
                onClick={async () => {
                  if (confirm('Supprimer définitivement cette tâche ?') && (await deleteTask(task.id))) onClose()
                }}
              >
                <Trash2 size={16} />
              </button>
            )}
            <button className="btn-ghost p-1.5" onClick={onClose} aria-label="Fermer">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="space-y-5 px-6 py-5">
            <textarea
              className="w-full resize-none bg-transparent text-lg leading-snug font-semibold outline-none"
              rows={Math.max(1, Math.ceil(title.length / 48))}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => title.trim() && title !== task.title && save({ title: title.trim() })}
            />

            <dl className="grid grid-cols-[120px_1fr] items-center gap-x-4 gap-y-2.5 text-sm">
              <dt className="text-zinc-500">Statut</dt>
              <dd>
                <select className="input py-1.5" value={askWaiting ? 'en_attente' : task.status} onChange={(e) => changeStatus(e.target.value as Status)}>
                  {STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </dd>
              {(task.status === 'en_attente' || askWaiting) && (
                <>
                  <dt className="font-medium text-amber-700 dark:text-amber-400">En attente de</dt>
                  <dd>
                    <PersonSelect
                      autoFocus={askWaiting}
                      value={task.waiting_on_id}
                      onChange={(id) => {
                        if (!id) return
                        setAskWaiting(false)
                        save({ status: 'en_attente', waiting_on_id: id })
                      }}
                      profiles={profiles}
                      placeholder="Choisir la personne attendue"
                    />
                  </dd>
                </>
              )}
              <dt className="text-zinc-500">Assignée à</dt>
              <dd>
                <PersonSelect value={task.assignee_id} onChange={(id) => save({ assignee_id: id })} profiles={profiles} placeholder="Personne" />
              </dd>
              <dt className="text-zinc-500">Catégorie</dt>
              <dd>
                <CategorySelect value={task.category_id} onChange={(id) => save({ category_id: id })} categories={categories} />
              </dd>
              <dt className="text-zinc-500">Échéance</dt>
              <dd>
                <input type="date" className="input py-1.5" value={task.due_date ?? ''} onChange={(e) => save({ due_date: e.target.value || null })} />
              </dd>
              <dt className="text-zinc-500">Priorité</dt>
              <dd>
                <Toggle checked={task.urgent} onChange={(v) => save({ urgent: v })} label={task.urgent ? <UrgentBadge /> : <span className="text-zinc-500">Normale</span>} />
              </dd>
            </dl>

            <div>
              <span className="label">Description</span>
              <textarea
                className="input min-h-28 resize-y"
                placeholder="Ajouter des détails…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={() => description !== task.description && save({ description })}
              />
            </div>

            <p className="text-xs text-zinc-400">
              Créée par {task.created_by ? profileById.get(task.created_by)?.full_name : '—'} le {formatDateTime(task.created_at)}
              {task.completed_at && ` · terminée le ${formatDateTime(task.completed_at)}`}
            </p>
          </div>

          <div className="border-t border-zinc-100 px-6 py-5 dark:border-zinc-800">
            <h3 className="mb-4 text-xs font-semibold tracking-wide text-zinc-500 uppercase">Activité</h3>
            <ol className="space-y-3">
              {timeline.map((e) =>
                e.type === 'comment' ? (
                  <li key={e.c.id} className="flex gap-3">
                    <Avatar profile={e.c.author_id ? profileById.get(e.c.author_id) : null} size={26} />
                    <div className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800">
                      <div className="mb-0.5 flex items-baseline gap-2 text-xs">
                        <span className="font-medium">{e.c.author_id ? profileById.get(e.c.author_id)?.full_name : '—'}</span>
                        <span className="text-zinc-400">{formatDateTime(e.c.created_at)}</span>
                      </div>
                      <p className="text-sm whitespace-pre-wrap">{e.c.body}</p>
                    </div>
                  </li>
                ) : (
                  <li key={`a${e.a.id}`} className="flex items-center gap-3 pl-1.5 text-xs text-zinc-500">
                    <span className="size-1.5 shrink-0 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                    <span>
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">{e.a.actor_id ? profileById.get(e.a.actor_id)?.full_name : 'Système'}</span> {describe(e.a)}
                      <span className="ml-1.5 text-zinc-400">{formatDateTime(e.a.created_at)}</span>
                    </span>
                  </li>
                ),
              )}
            </ol>
            <form onSubmit={addComment} className="mt-4 flex gap-2">
              <textarea
                className="input min-h-10 resize-y"
                rows={1}
                placeholder="Écrire un commentaire…"
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) addComment(e)
                }}
              />
              <button className="btn-primary self-end" disabled={!newComment.trim()}>
                Envoyer
              </button>
            </form>
          </div>
        </div>
      </aside>
    </div>
  )
}
