import { useEffect, useState } from 'react'
import type { Status } from '../lib/types'
import { STATUSES } from '../lib/constants'
import { useData } from '../lib/data'
import { CategorySelect, Modal, PersonSelect, Toggle, UrgentBadge } from './ui'

export function NewTaskDialog({ open, onClose, initialStatus, currentUserId }: { open: boolean; onClose: () => void; initialStatus: Status; currentUserId: string }) {
  const { profiles, categories, tasks, createTask } = useData()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<Status>(initialStatus)
  const [assignee, setAssignee] = useState<string | null>(currentUserId)
  const [waitingOn, setWaitingOn] = useState<string | null>(null)
  const [category, setCategory] = useState<string | null>(null)
  const [urgent, setUrgent] = useState(false)
  const [due, setDue] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setTitle('')
      setDescription('')
      setStatus(initialStatus)
      setAssignee(currentUserId)
      setWaitingOn(null)
      setCategory(null)
      setUrgent(false)
      setDue('')
    }
  }, [open, initialStatus, currentUserId])

  const needsWaiting = status === 'en_attente' && !waitingOn

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || needsWaiting) return
    setSaving(true)
    const min = Math.min(0, ...tasks.filter((t) => t.status === status).map((t) => t.position))
    const ok = await createTask({
      title: title.trim(),
      description: description.trim(),
      status,
      assignee_id: assignee,
      waiting_on_id: status === 'en_attente' ? waitingOn : null,
      category_id: category,
      urgent,
      due_date: due || null,
      position: min - 1024,
    })
    setSaving(false)
    if (ok) onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Nouvelle tâche" width="max-w-lg">
      <form onSubmit={submit} className="space-y-4">
        <input autoFocus className="input text-base font-medium" placeholder="Titre de la tâche" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} />
        <textarea className="input min-h-24 resize-y" placeholder="Description (facultatif)" value={description} onChange={(e) => setDescription(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="label">Statut</span>
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
              {STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="label">Catégorie</span>
            <CategorySelect value={category} onChange={setCategory} categories={categories} />
          </div>
          {status === 'en_attente' && (
            <div className="col-span-2">
              <span className="label">En attente de</span>
              <PersonSelect value={waitingOn} onChange={setWaitingOn} profiles={profiles} placeholder="Choisir la personne attendue" />
            </div>
          )}
          <div>
            <span className="label">Assignée à</span>
            <PersonSelect value={assignee} onChange={setAssignee} profiles={profiles} placeholder="Personne" />
          </div>
          <div>
            <span className="label">Échéance</span>
            <input type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <Toggle checked={urgent} onChange={setUrgent} label={urgent ? <UrgentBadge /> : <span className="text-zinc-500">Urgent</span>} />
          <div className="flex gap-2">
            <button type="button" className="btn-ghost" onClick={onClose}>
              Annuler
            </button>
            <button className="btn-primary" disabled={!title.trim() || needsWaiting || saving}>
              Créer la tâche
            </button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
