import { useEffect, useRef, useState } from 'react'
import { Flame } from 'lucide-react'
import { columnPatch, statusOf } from '../lib/constants'
import { useData } from '../lib/data'
import { inlineIds, pastedFileName, uploadAttachment } from '../lib/attachments'
import { AutoTextarea, Modal } from './ui'
import { CategoryChips, InfoFromPicker, InfoQuestion, PersonPicker, WaitingPicker, type Waiting, StatusPills, rememberCompany, useSuggestedPeople } from './pickers'
import { AttachmentList, DescriptionEditor, DescriptionView, type FileItem } from './Description'
import { VoiceTask, type TaskDraft } from './VoiceTask'

interface Pending extends FileItem {
  file: File
  inline: boolean
}

export function NewTaskDialog({ open, onClose, initialColumn, currentUserId, dictate = false }: { dictate?: boolean; open: boolean; onClose: () => void; initialColumn: string | null; currentUserId: string }) {
  const { profiles, categories, tasks, createTask, columns, columnOf } = useData()
  const [urgent, setUrgent] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [colId, setColId] = useState<string | null>(initialColumn)
  const column = columns.find((c) => c.id === colId) ?? columns.find((c) => c.system_status === 'a_faire')
  const status = column ? statusOf(column) : 'a_faire'
  const [category, setCategory] = useState<string | null>(null)
  const [assignee, setAssignee] = useState<string | null>(currentUserId)
  const [waiting, setWaiting] = useState<Waiting>({ waiting_on_id: null, waiting_on_company: null })
  const [info, setInfo] = useState<{ info_from_id: string | null; info_from_company: string | null }>({ info_from_id: null, info_from_company: null })
  const [due, setDue] = useState('')
  const [question, setQuestion] = useState('')
  const [files, setFiles] = useState<Pending[]>([])
  const [preview, setPreview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const suggestedAssignees = useSuggestedPeople(tasks, profiles, currentUserId, 'assignee_id')
  const suggestedWaiting = useSuggestedPeople(tasks, profiles, currentUserId, 'waiting_on_id')

  useEffect(() => {
    if (open) {
      setUrgent(false)
      setTitle('')
      setDescription('')
      setColId(initialColumn)
      setCategory(null)
      setAssignee(currentUserId)
      setWaiting({ waiting_on_id: null, waiting_on_company: null })
      setInfo({ info_from_id: null, info_from_company: null })
      setDue('')
      setQuestion('')
      setFiles([])
      setPreview(false)
      setError(null)
      lastDraft.current = null
    } else {
      files.forEach((f) => f.url && URL.revokeObjectURL(f.url))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialColumn, currentUserId])

  /** Dernier résultat de la dictée : remplacé si on dicte à nouveau, sans écraser ce qui a été saisi à la main. */
  const lastDraft = useRef<TaskDraft | null>(null)
  function applyDraft(d: TaskDraft) {
    const last = lastDraft.current
    lastDraft.current = d
    if (!last) setColId(columns.find((c) => c.system_status === 'a_faire')?.id ?? null)
    setTitle(d.title)
    setUrgent((current) => d.urgent || (current && !last?.urgent))
    setAssignee(d.assignee_id)
    setCategory((current) => d.category_id ?? current)
    setDue((current) => d.due_date ?? current)
    setDescription((current) => (!current.trim() || current === last?.description ? d.description : [current, d.description].filter(Boolean).join('\n\n')))
  }

  const missing =
    status === 'en_attente' && !waiting.waiting_on_id && !waiting.waiting_on_company?.trim()
      ? 'Indique la personne ou l’entreprise attendue'
      : status === 'besoin_infos' && !info.info_from_id && !info.info_from_company?.trim()
        ? 'Indique à qui tu demandes l’info'
        : status === 'besoin_infos' && !question.trim() && !description.trim()
          ? 'Précise la question ou ce qui est demandé'
          : null

  function addFiles(list: File[], inline: boolean) {
    const items = list.map((file) => {
      const name = inline ? pastedFileName(file) : file.name
      return { id: crypto.randomUUID(), name, size: file.size, mime: file.type, url: URL.createObjectURL(file), file, inline }
    })
    setFiles((f) => [...f, ...items])
    return items
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || missing) return
    setSaving(true)
    setError(null)
    const id = crypto.randomUUID()
    const min = Math.min(0, ...tasks.filter((t) => columnOf(t)?.id === column?.id).map((t) => t.position))
    const created = await createTask({
      id,
      title: title.trim(),
      description: description.trim(),
      ...(column ? columnPatch(column) : { status }),
      urgent,
      category_id: category,
      assignee_id: assignee,
      waiting_on_id: status === 'en_attente' ? waiting.waiting_on_id : null,
      waiting_on_company: status === 'en_attente' ? waiting.waiting_on_company?.trim() || null : null,
      info_from_id: status === 'besoin_infos' ? info.info_from_id : null,
      info_from_company: status === 'besoin_infos' ? info.info_from_company?.trim() || null : null,
      info_question: status === 'besoin_infos' ? question.trim() || null : null,
      due_date: due || null,
      position: min - 1024,
    })
    if (!created) {
      setSaving(false)
      return
    }
    rememberCompany(info.info_from_company)
    rememberCompany(waiting.waiting_on_company)
    const used = inlineIds(description)
    const failures: string[] = []
    for (const f of files.filter((f) => !f.inline || used.has(f.id))) {
      try {
        await uploadAttachment(id, f.file, { id: f.id, inline: f.inline, name: f.name })
      } catch (err) {
        failures.push((err as Error).message)
      }
    }
    setSaving(false)
    if (failures.length) setError(`Tâche créée, mais ${failures.length} fichier(s) non envoyé(s) : ${failures.join(', ')}`)
    else onClose()
  }

  const attachments = files.filter((f) => !f.inline)
  const urls = Object.fromEntries(files.map((f) => [f.id, f.url!]))

  return (
    <Modal open={open} onClose={onClose} title="Nouvelle tâche" width="max-w-2xl">
      <form onSubmit={submit} className="space-y-5">
        <VoiceTask onDraft={applyDraft} autoStart={dictate} />

        <button
          type="button"
          onClick={() => setUrgent(!urgent)}
          className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition ${
            urgent
              ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-400'
              : 'border-zinc-200 text-zinc-500 hover:border-zinc-300 dark:border-zinc-800'
          }`}
        >
          <Flame size={16} className={urgent ? 'text-red-500' : ''} />
          {urgent ? 'Urgent' : 'Marquer comme urgent'}
          <span className={`ml-auto h-5 w-9 rounded-full p-0.5 transition ${urgent ? 'bg-red-500' : 'bg-zinc-200 dark:bg-zinc-700'}`}>
            <span className={`block size-4 rounded-full bg-white shadow transition ${urgent ? 'translate-x-4' : ''}`} />
          </span>
        </button>

        <AutoTextarea
          autoFocus={!dictate}
          className="input text-base leading-snug font-medium"
          placeholder="Titre de la tâche"
          value={title}
          maxLength={300}
          onChange={setTitle}
          onEnter={() => (document.getElementById('new-task-desc') as HTMLTextAreaElement | null)?.focus()}
        />

        <div>
          <span className="label">Colonne</span>
          <StatusPills value={column?.id} onChange={(c) => setColId(c.id)} columns={columns} />
        </div>

        {status === 'en_attente' && (
          <div className="rounded-lg bg-amber-50/70 p-3 dark:bg-amber-500/5">
            <span className="label text-amber-700 dark:text-amber-400">En attente de</span>
            <WaitingPicker value={waiting} onChange={setWaiting} profiles={profiles} suggested={suggestedWaiting} tasks={tasks} />
          </div>
        )}
        {status === 'besoin_infos' && (
          <div className="rounded-lg bg-violet-50/70 p-3 dark:bg-violet-500/5">
            <span className="label text-violet-700 dark:text-violet-400">Infos demandées à</span>
            <InfoFromPicker personId={info.info_from_id} company={info.info_from_company} onChange={setInfo} profiles={profiles} suggested={suggestedAssignees} tasks={tasks} />
            <InfoQuestion value={question} onChange={setQuestion} required={!description.trim()} />
          </div>
        )}

        <div>
          <span className="label">Catégorie</span>
          <CategoryChips value={category} onChange={setCategory} categories={categories} />
        </div>

        <div>
          <span className="label">Assignée à</span>
          <PersonPicker value={assignee} onChange={setAssignee} profiles={profiles} suggested={suggestedAssignees} />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="label mb-0">Description</span>
            {files.some((f) => f.inline) && (
              <button type="button" className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100" onClick={() => setPreview(!preview)}>
                {preview ? 'Modifier' : 'Aperçu avec images'}
              </button>
            )}
          </div>
          {preview ? (
            <div className="input min-h-28 cursor-text" onClick={() => setPreview(false)}>
              <DescriptionView text={description} urls={urls} />
            </div>
          ) : (
            <DescriptionEditor id="new-task-desc" value={description} onChange={setDescription} onImages={async (list) => addFiles(list, true)} />
          )}
        </div>


        <div>
          <span className="label">Pièces jointes</span>
          <AttachmentList items={attachments} onAdd={(list) => addFiles(list, false)} onRemove={(id) => setFiles((f) => f.filter((x) => x.id !== id))} />
        </div>

        <div className="w-44">
          <span className="label">Échéance</span>
          <input type="date" className="input py-1.5" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex items-center justify-end gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          {missing && <span className="mr-auto text-xs text-zinc-400">{missing}</span>}
          <button type="button" className="btn-ghost" onClick={onClose}>
            Annuler
          </button>
          <button className="btn-primary" disabled={!title.trim() || !!missing || saving}>
            {saving ? 'Création…' : 'Créer la tâche'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
