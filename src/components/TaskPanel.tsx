import { useEffect, useState } from 'react'
import { CheckCircle2, Flame, RotateCcw, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Activity, BoardColumn, Comment, Task } from '../lib/types'
import { columnPatch, formatDateTime, statusLabel } from '../lib/constants'
import { useData } from '../lib/data'
import { useAuth } from '../lib/auth'
import { Avatar, UrgentBadge } from './ui'
import type { Attachment } from '../lib/types'
import { deleteAttachment, pastedFileName, signedUrls, uploadAttachment } from '../lib/attachments'
import { CategoryChips, InfoFromPicker, InfoQuestion, PersonPicker, WaitingPicker, type Waiting, StatusPills, rememberCompany, useSuggestedPeople } from './pickers'
import { AttachmentList, DescriptionEditor, DescriptionView } from './Description'

type Entry = { type: 'comment'; at: string; c: Comment } | { type: 'activity'; at: string; a: Activity }

export function TaskPanel({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const { tasks, profiles, categories, profileById, categoryById, updateTask, trashTask, columns, columnOf } = useData()
  const { profile } = useAuth()
  const task = tasks.find((t) => t.id === taskId)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [comments, setComments] = useState<Comment[]>([])
  const [activity, setActivity] = useState<Activity[]>([])
  const [newComment, setNewComment] = useState('')
  const [askInfo, setAskInfo] = useState(false)
  const [question, setQuestion] = useState('')
  const [waitDraft, setWaitDraft] = useState<Waiting>({ waiting_on_id: null, waiting_on_company: null })
  const [infoDraft, setInfoDraft] = useState<{ info_from_id: string | null; info_from_company: string | null }>({ info_from_id: null, info_from_company: null })
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [editingDesc, setEditingDesc] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const suggestedAssignees = useSuggestedPeople(tasks, profiles, profile?.id ?? '', 'assignee_id')
  const suggestedWaiting = useSuggestedPeople(tasks, profiles, profile?.id ?? '', 'waiting_on_id')

  useEffect(() => {
    let alive = true
    async function loadFiles() {
      const { data } = await supabase.from('task_attachments').select('*').eq('task_id', taskId).order('created_at')
      if (!alive || !data) return
      setAttachments(data as Attachment[])
      const u = await signedUrls(data as Attachment[])
      if (alive) setUrls(u)
    }
    loadFiles()
    const ch = supabase
      .channel(`files:${taskId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_attachments', filter: `task_id=eq.${taskId}` }, loadFiles)
      .subscribe()
    return () => {
      alive = false
      supabase.removeChannel(ch)
    }
  }, [taskId])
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
      const typing = (e.target as HTMLElement).closest('input,textarea,select,[contenteditable]') || document.querySelector('[role=dialog]')
      if (typing) return
      if (e.key === 'Escape') onClose()
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        document.getElementById('trash-task')?.click()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      alive = false
      supabase.removeChannel(ch)
      window.removeEventListener('keydown', onKey)
    }
  }, [taskId, onClose])

  useEffect(() => {
    if (!askWaiting) setWaitDraft({ waiting_on_id: task?.waiting_on_id ?? null, waiting_on_company: task?.waiting_on_company ?? null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, task?.waiting_on_id, task?.waiting_on_company])

  useEffect(() => {
    if (!askInfo) setInfoDraft({ info_from_id: task?.info_from_id ?? null, info_from_company: task?.info_from_company ?? null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, task?.info_from_id, task?.info_from_company])

  useEffect(() => {
    if (!askInfo) setQuestion(task?.info_question ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, task?.info_question])

  if (!task) return null
  const questionNeeded = !task.description.trim()
  const canDelete = profile?.role === 'admin' || task.created_by === profile?.id
  const save = (patch: Partial<Task>) => updateTask(task.id, patch)

  function changeStatus(c: BoardColumn) {
    const s = c.system_status
    setAskWaiting(false)
    setAskInfo(false)
    if (s === 'en_attente' && task!.status !== 'en_attente') {
      setWaitDraft({ waiting_on_id: null, waiting_on_company: null })
      setAskWaiting(true)
      return
    }
    if (s === 'besoin_infos' && task!.status !== 'besoin_infos') {
      setInfoDraft({ info_from_id: null, info_from_company: null })
      setQuestion('')
      setAskInfo(true)
      return
    }
    save(columnPatch(c))
  }

  async function addFiles(list: File[], inline: boolean) {
    setFileError(null)
    const out: { id: string; name: string }[] = []
    for (const f of list) {
      try {
        const a = await uploadAttachment(task!.id, f, { inline, name: inline ? pastedFileName(f) : f.name })
        out.push({ id: a.id, name: a.name })
        setAttachments((l) => [...l, a])
        const u = await signedUrls([a])
        setUrls((m) => ({ ...m, ...u }))
      } catch (err) {
        setFileError((err as Error).message)
      }
    }
    return out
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
      case 'info_from':
        return `a demandé des infos à ${who(a.to_value)}`
      case 'info_question':
        return `a demandé : « ${a.to_value} »`
      case 'info_from_company':
        return `a demandé des infos à ${a.to_value}`
      case 'waiting_on_company':
        return `attend le retour de ${a.to_value}`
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
                id="trash-task"
                className="btn-ghost p-1.5 hover:text-red-600"
                title="Mettre à la corbeille (touche Suppr)"
                onClick={async () => {
                  if (await trashTask(task.id)) onClose()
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

            <button
              type="button"
              onClick={() => save({ urgent: !task.urgent })}
              className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm font-medium transition ${
                task.urgent
                  ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-400'
                  : 'border-zinc-200 text-zinc-500 hover:border-zinc-300 dark:border-zinc-800'
              }`}
            >
              <Flame size={16} className={task.urgent ? 'text-red-500' : ''} />
              {task.urgent ? 'Urgent' : 'Marquer comme urgent'}
              <span className={`ml-auto h-5 w-9 rounded-full p-0.5 transition ${task.urgent ? 'bg-red-500' : 'bg-zinc-200 dark:bg-zinc-700'}`}>
                <span className={`block size-4 rounded-full bg-white shadow transition ${task.urgent ? 'translate-x-4' : ''}`} />
              </span>
            </button>

            <div>
              <span className="label">Statut</span>
              <StatusPills value={(askWaiting ? columns.find((c) => c.system_status === 'en_attente') : askInfo ? columns.find((c) => c.system_status === 'besoin_infos') : columnOf(task))?.id} onChange={changeStatus} columns={columns} />
            </div>

            {(task.status === 'en_attente' || askWaiting) && (
              <div className="rounded-lg bg-amber-50/70 p-3 dark:bg-amber-500/5">
                <span className="label text-amber-700 dark:text-amber-400">En attente de</span>
                <WaitingPicker
                  autoFocus={askWaiting}
                  value={waitDraft}
                  profiles={profiles}
                  suggested={suggestedWaiting}
                  tasks={tasks}
                  onChange={(v) => {
                    setWaitDraft(v)
                    // une personne choisie s'enregistre tout de suite ; une entreprise à la sortie du champ
                    if (v.waiting_on_id) {
                      setAskWaiting(false)
                      save({ status: 'en_attente', waiting_on_id: v.waiting_on_id, waiting_on_company: null })
                    }
                  }}
                  onCompanyBlur={() => {
                    const company = waitDraft.waiting_on_company?.trim()
                    if (company && company !== task.waiting_on_company) {
                      setAskWaiting(false)
                      save({ status: 'en_attente', waiting_on_id: null, waiting_on_company: company })
                    }
                  }}
                />
              </div>
            )}

            {(task.status === 'besoin_infos' || askInfo) && (
              <div className="rounded-lg bg-violet-50/70 p-3 dark:bg-violet-500/5">
                <span className="label text-violet-700 dark:text-violet-400">Infos demandées à</span>
                <InfoFromPicker
                  personId={infoDraft.info_from_id}
                  company={infoDraft.info_from_company}
                  profiles={profiles}
                  suggested={suggestedAssignees}
                  tasks={tasks}
                  onChange={(v) => {
                    setInfoDraft(v)
                    if (!askInfo && v.info_from_id) save(v)
                  }}
                  onCompanyBlur={() => {
                    const company = infoDraft.info_from_company?.trim()
                    if (!askInfo && company && company !== task.info_from_company) save({ info_from_id: null, info_from_company: company })
                  }}
                />
                <InfoQuestion
                  value={question}
                  onChange={setQuestion}
                  required={!task.description.trim()}
                  onBlur={() => !askInfo && (question.trim() || null) !== task.info_question && (question.trim() || !questionNeeded) && save({ info_question: question.trim() || null })}
                />
                {askInfo && (
                  <button
                    type="button"
                    className="btn-primary mt-2 py-1.5 text-xs"
                    disabled={(!infoDraft.info_from_id && !infoDraft.info_from_company?.trim()) || (questionNeeded && !question.trim())}
                    onClick={() => {
                      const company = infoDraft.info_from_company?.trim() || null
                      rememberCompany(company)
                      setAskInfo(false)
                      save({ status: 'besoin_infos', info_from_id: company ? null : infoDraft.info_from_id, info_from_company: company, info_question: question.trim() || null })
                    }}
                  >
                    Passer en « Besoin d’infos »
                  </button>
                )}
              </div>
            )}

            <div>
              <span className="label">Catégorie</span>
              <CategoryChips value={task.category_id} onChange={(id) => save({ category_id: id })} categories={categories} />
            </div>

            <div>
              <span className="label">Assignée à</span>
              <PersonPicker value={task.assignee_id} onChange={(id) => save({ assignee_id: id })} profiles={profiles} suggested={suggestedAssignees} />
            </div>

            <div className="w-44">
              <span className="label">Échéance</span>
              <input type="date" className="input py-1.5" value={task.due_date ?? ''} onChange={(e) => save({ due_date: e.target.value || null })} />
            </div>

            <div>
              <span className="label">Description</span>
              {editingDesc ? (
                <DescriptionEditor
                  autoFocus
                  value={description}
                  onChange={setDescription}
                  onImages={(list) => addFiles(list, true)}
                  onBlur={() => {
                    setEditingDesc(false)
                    if (description !== task.description) save({ description })
                  }}
                />
              ) : (
                <div
                  className="-mx-2 min-h-12 cursor-text rounded-lg px-2 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                  onClick={() => setEditingDesc(true)}
                  title="Cliquer pour modifier"
                >
                  <DescriptionView text={description} urls={urls} placeholder="Ajouter des détails… (tu peux coller des images)" />
                </div>
              )}
            </div>

            <div>
              <span className="label">Pièces jointes</span>
              <AttachmentList
                items={attachments.filter((a) => !a.inline).map((a) => ({ ...a, url: urls[a.id] }))}
                onAdd={(list) => addFiles(list, false)}
                canRemove={(id) => profile?.role === 'admin' || attachments.find((a) => a.id === id)?.uploaded_by === profile?.id}
                onRemove={async (id) => {
                  const a = attachments.find((x) => x.id === id)
                  if (!a || !confirm(`Supprimer « ${a.name} » ?`)) return
                  try {
                    await deleteAttachment(a)
                    setAttachments((l) => l.filter((x) => x.id !== id))
                  } catch (err) {
                    setFileError((err as Error).message)
                  }
                }}
              />
              {fileError && <p className="mt-2 text-xs text-red-600">{fileError}</p>}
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
