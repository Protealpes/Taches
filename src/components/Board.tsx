import { useMemo, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { Plus } from 'lucide-react'
import type { Status, Task } from '../lib/types'
import { STATUSES } from '../lib/constants'
import { useData } from '../lib/data'
import { SortableTaskCard, TaskCardView } from './TaskCard'
import { Avatar, Modal } from './ui'
import { InfoFromPicker, PersonPicker, rememberCompany, useSuggestedPeople } from './pickers'

export interface Filters {
  mine: boolean
  urgent: boolean
  person: string | null
  category: string | null
  q: string
}

function sortColumn(status: Status, list: Task[], nameOf: (id: string | null) => string) {
  const sorted = list.slice().sort((a, b) => a.position - b.position)
  if (status === 'en_attente') sorted.sort((a, b) => nameOf(a.waiting_on_id).localeCompare(nameOf(b.waiting_on_id), 'fr'))
  if (status === 'termine') sorted.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  return sorted
}

function positionBetween(before?: Task, after?: Task) {
  if (!before && !after) return 1024
  if (!before) return after!.position - 1024
  if (!after) return before.position + 1024
  return (before.position + after.position) / 2
}

function Column({ status, children, count, onAdd }: { status: (typeof STATUSES)[number]; children: React.ReactNode; count: number; onAdd: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${status.id}`, data: { status: status.id } })
  return (
    <section className="flex w-[290px] shrink-0 flex-col">
      <header className="mb-2.5 flex items-center gap-2 px-1">
        <span className={`size-2 rounded-full ${status.dot}`} />
        <h2 className="text-[13px] font-semibold">{status.label}</h2>
        <span className="text-xs text-zinc-400 tabular-nums">{count}</span>
        <button className="btn-ghost ml-auto p-1" onClick={onAdd} aria-label={`Ajouter dans ${status.label}`}>
          <Plus size={15} />
        </button>
      </header>
      <div
        ref={setNodeRef}
        className={`flex min-h-32 flex-1 flex-col gap-2 rounded-xl p-1.5 transition ${isOver ? 'bg-zinc-200/60 dark:bg-zinc-800/60' : 'bg-zinc-100/70 dark:bg-zinc-900/50'}`}
      >
        {children}
      </div>
    </section>
  )
}

export function Board({ filters, onOpen, onAdd, currentUserId }: { filters: Filters; onOpen: (id: string) => void; onAdd: (s: Status) => void; currentUserId: string }) {
  const { tasks, profiles, profileById, updateTask } = useData()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [pendingWait, setPendingWait] = useState<{ id: string; position: number } | null>(null)
  const [waitPerson, setWaitPerson] = useState<string | null>(null)
  const [pendingInfo, setPendingInfo] = useState<{ id: string; position: number } | null>(null)
  const [info, setInfo] = useState<{ info_from_id: string | null; info_from_company: string | null }>({ info_from_id: null, info_from_company: null })
  const suggestedWaiting = useSuggestedPeople(tasks, profiles, currentUserId, 'waiting_on_id')
  const suggestedPeople = useSuggestedPeople(tasks, profiles, currentUserId, 'assignee_id')

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const nameOf = (id: string | null) => (id ? profileById.get(id)?.full_name ?? '' : '')

  const visible = useMemo(() => {
    const q = filters.q.trim().toLowerCase()
    return tasks.filter((t) => {
      if (filters.mine && t.assignee_id !== currentUserId && t.waiting_on_id !== currentUserId) return false
      if (filters.urgent && !t.urgent) return false
      if (filters.person && t.assignee_id !== filters.person && t.waiting_on_id !== filters.person) return false
      if (filters.category && t.category_id !== filters.category) return false
      if (q && !t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) return false
      return true
    })
  }, [tasks, filters, currentUserId])

  const columns = useMemo(() => {
    const map = new Map<Status, Task[]>()
    for (const s of STATUSES) map.set(s.id, sortColumn(s.id, visible.filter((t) => t.status === s.id), nameOf))
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, profileById])

  const activeTask = activeId ? tasks.find((t) => t.id === activeId) : undefined

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id))
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null)
    const { active, over } = e
    if (!over) return
    const task = tasks.find((t) => t.id === active.id)
    if (!task) return
    const overTask = over.data.current?.task as Task | undefined
    const target: Status = overTask ? overTask.status : (over.data.current?.status as Status)
    if (!target) return

    const list = (columns.get(target) ?? []).filter((t) => t.id !== task.id)
    let index = list.length
    if (overTask && overTask.id !== task.id) {
      index = list.findIndex((t) => t.id === overTask.id)
      const fromList = columns.get(task.status) ?? []
      if (task.status === target && fromList.findIndex((t) => t.id === task.id) < fromList.findIndex((t) => t.id === overTask.id)) index += 1
    } else if (overTask && overTask.id === task.id) {
      return
    }
    const position = positionBetween(list[index - 1], list[index])

    if (target === 'en_attente' && task.status !== 'en_attente') {
      setWaitPerson(null)
      setPendingWait({ id: task.id, position })
      return
    }
    if (target === 'besoin_infos' && task.status !== 'besoin_infos') {
      setInfo({ info_from_id: null, info_from_company: null })
      setPendingInfo({ id: task.id, position })
      return
    }
    if (target === task.status && Math.abs(position - task.position) < 1e-9) return
    updateTask(task.id, { status: target, position })
  }

  function renderColumn(status: Status) {
    const list = columns.get(status) ?? []
    if (status !== 'en_attente') return list.map((t) => <SortableTaskCard key={t.id} task={t} onOpen={() => onOpen(t.id)} />)
    // Colonne « En attente » : regroupée par personne attendue
    const groups: { id: string | null; items: Task[] }[] = []
    for (const t of list) {
      const g = groups.find((x) => x.id === t.waiting_on_id)
      if (g) g.items.push(t)
      else groups.push({ id: t.waiting_on_id, items: [t] })
    }
    return groups.map((g) => (
      <div key={g.id ?? 'none'} className="flex flex-col gap-2">
        <div className="flex items-center gap-2 px-1.5 pt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
          <Avatar profile={g.id ? profileById.get(g.id) : null} size={18} />
          En attente de {nameOf(g.id) || '?'}
          <span className="text-zinc-400">{g.items.length}</span>
        </div>
        {g.items.map((t) => (
          <SortableTaskCard key={t.id} task={t} onOpen={() => onOpen(t.id)} />
        ))}
      </div>
    ))
  }

  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
        <div className="flex h-full gap-4 overflow-x-auto px-6 pb-6">
          {STATUSES.map((s) => {
            const list = columns.get(s.id) ?? []
            return (
              <Column key={s.id} status={s} count={list.length} onAdd={() => onAdd(s.id)}>
                <SortableContext items={list.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                  {renderColumn(s.id)}
                </SortableContext>
                {list.length === 0 && <p className="px-2 py-6 text-center text-xs text-zinc-400">Aucune tâche</p>}
              </Column>
            )
          })}
        </div>
        <DragOverlay>{activeTask ? <TaskCardView task={activeTask} dragging /> : null}</DragOverlay>
      </DndContext>

      <Modal open={!!pendingWait} onClose={() => setPendingWait(null)} title="En attente de qui ?">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!pendingWait || !waitPerson) return
            await updateTask(pendingWait.id, { status: 'en_attente', waiting_on_id: waitPerson, position: pendingWait.position })
            setPendingWait(null)
          }}
          className="space-y-4"
        >
          <p className="text-sm text-zinc-500">Choisis la personne dont on attend le retour pour cette tâche.</p>
          <PersonPicker autoFocus value={waitPerson} onChange={setWaitPerson} profiles={profiles} suggested={suggestedWaiting} allowNone={false} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setPendingWait(null)}>
              Annuler
            </button>
            <button className="btn-primary" disabled={!waitPerson}>
              Mettre en attente
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!pendingInfo} onClose={() => setPendingInfo(null)} title="À qui demandes-tu l’info ?">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const company = info.info_from_company?.trim() || null
            if (!pendingInfo || (!info.info_from_id && !company)) return
            rememberCompany(company)
            await updateTask(pendingInfo.id, { status: 'besoin_infos', info_from_id: info.info_from_id, info_from_company: company, position: pendingInfo.position })
            setPendingInfo(null)
          }}
          className="space-y-4"
        >
          <InfoFromPicker personId={info.info_from_id} company={info.info_from_company} onChange={setInfo} profiles={profiles} suggested={suggestedPeople} tasks={tasks} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setPendingInfo(null)}>
              Annuler
            </button>
            <button className="btn-primary" disabled={!info.info_from_id && !info.info_from_company?.trim()}>
              Valider
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}
