import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  closestCenter,
  closestCorners,
  pointerWithin,
  type CollisionDetection,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { Building2, Plus } from 'lucide-react'
import type { BoardColumn, Status, Task } from '../lib/types'
import { columnPatch, statusOf } from '../lib/constants'
import { useData } from '../lib/data'
import { SortableTaskCard, TaskCardView } from './TaskCard'
import { Avatar, Modal } from './ui'
import { InfoFromPicker, InfoQuestion, WaitingPicker, type Waiting, rememberCompany, useSuggestedPeople } from './pickers'

export interface Filters {
  mine: boolean
  urgent: boolean
  person: string | null
  category: string | null
  q: string
}

/** Groupe d'une tâche : seule la colonne « En attente » est regroupée (par personne ou entreprise attendue). */
function groupOf(t: Task, waiting: boolean) {
  if (waiting) return t.waiting_on_company ? 'co:' + t.waiting_on_company.toLowerCase() : 'p:' + (t.waiting_on_id ?? '')
  return ''
}
function groupLabel(t: Task, waiting: boolean, nameOf: (id: string | null) => string) {
  return waiting ? t.waiting_on_company ?? nameOf(t.waiting_on_id) : ''
}

function sortColumn(status: Status, list: Task[], nameOf: (id: string | null) => string, custom = false) {
  const waiting = status === 'en_attente' && !custom
  const done = status === 'termine'
  const sorted = list.slice().sort((a, b) => a.position - b.position)
  if (done && !custom) sorted.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  // Les tâches urgentes passent toujours en haut de leur groupe ; entre elles, l'ordre reste libre.
  if (!done) sorted.sort((a, b) => Number(b.urgent) - Number(a.urgent))
  // Groupes : ceux qui contiennent une tâche urgente d'abord, puis par ordre alphabétique.
  const urgentGroups = new Set(done ? [] : sorted.filter((t) => t.urgent).map((t) => groupOf(t, waiting)))
  return sorted.sort((a, b) => {
    const ga = groupOf(a, waiting)
    const gb = groupOf(b, waiting)
    if (ga === gb) return 0
    const u = Number(urgentGroups.has(gb)) - Number(urgentGroups.has(ga))
    return u || groupLabel(a, waiting, nameOf).localeCompare(groupLabel(b, waiting, nameOf), 'fr') || ga.localeCompare(gb)
  })
}

function positionBetween(before?: Task, after?: Task) {
  if (!before && !after) return 1024
  if (!before) return after!.position - 1024
  if (!after) return before.position + 1024
  return (before.position + after.position) / 2
}

function Column({ status, children, count, onAdd, target, dragging }: { status: BoardColumn; children: React.ReactNode; count: number; onAdd: () => void; target: boolean; dragging: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${status.id}`, data: { status: status.id } })
  const active = target || isOver
  return (
    <section data-column={status.id} aria-label={status.name} className="flex w-[calc(100vw-2rem)] shrink-0 snap-center flex-col max-md:min-h-0 md:w-[290px]">
      <header className="mb-2.5 hidden md:flex items-center gap-2 px-1">
        <span className="size-2 rounded-full" style={{ background: status.color }} />
        <h2 className="text-[13px] font-semibold">{status.name}</h2>
        <span className="text-xs text-zinc-400 tabular-nums">{count}</span>
        <button className="btn-ghost ml-auto p-1" onClick={onAdd} aria-label={`Ajouter dans ${status.name}`}>
          <Plus size={15} />
        </button>
      </header>
      <div
        ref={setNodeRef}
        className={`flex min-h-32 flex-1 flex-col gap-2 rounded-xl border-2 p-1.5 transition max-md:overflow-y-auto max-md:overscroll-y-contain ${
          active
            ? 'border-dashed border-zinc-400 bg-zinc-200/70 dark:border-zinc-500 dark:bg-zinc-800/70'
            : dragging
              ? 'border-dashed border-zinc-200 bg-zinc-100/40 dark:border-zinc-800 dark:bg-zinc-900/30'
              : 'border-transparent bg-zinc-100/70 dark:bg-zinc-900/50'
        }`}
      >
        {children}
      </div>
    </section>
  )
}

export function Board({ filters, onOpen, onAdd, currentUserId, isAdmin, panelOpen }: { filters: Filters; onOpen: (id: string) => void; onAdd: (columnId: string) => void; currentUserId: string; isAdmin: boolean; panelOpen: boolean }) {
  const { tasks, profiles, profileById, updateTask, trashTask, columns: boardColumns, columnOf } = useData()
  const [hovered, setHovered] = useState<string | null>(null)
  const canTrash = (t: Task) => isAdmin || t.created_by === currentUserId

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (panelOpen || !hovered || (e.key !== 'Delete' && e.key !== 'Backspace')) return
      if ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable]') || document.querySelector('[role=dialog]')) return
      const t = tasks.find((x) => x.id === hovered)
      if (t && canTrash(t)) {
        e.preventDefault()
        setHovered(null)
        trashTask(t.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hovered, panelOpen, tasks, trashTask])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [pendingWait, setPendingWait] = useState<{ id: string; position: number } | null>(null)
  const [wait, setWait] = useState<Waiting>({ waiting_on_id: null, waiting_on_company: null })
  const [pendingInfo, setPendingInfo] = useState<{ id: string; position: number } | null>(null)
  const [info, setInfo] = useState<{ info_from_id: string | null; info_from_company: string | null }>({ info_from_id: null, info_from_company: null })
  const [question, setQuestion] = useState('')
  const pendingInfoTask = pendingInfo ? tasks.find((t) => t.id === pendingInfo.id) : undefined
  const questionRequired = !pendingInfoTask?.description.trim()
  const suggestedWaiting = useSuggestedPeople(tasks, profiles, currentUserId, 'waiting_on_id')
  const suggestedPeople = useSuggestedPeople(tasks, profiles, currentUserId, 'assignee_id')

  // Au doigt, glisser fait défiler ; un appui long prend la carte.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const nameOf = (id: string | null) => (id ? profileById.get(id)?.full_name ?? '' : '')

  const visible = useMemo(() => {
    const q = filters.q.trim().toLowerCase()
    return tasks.filter((t) => {
      // « Mes tâches » : créées par moi, assignées à moi, ou où l'on m'attend / me demande une info
      if (filters.mine && ![t.created_by, t.assignee_id, t.waiting_on_id, t.info_from_id].includes(currentUserId)) return false
      if (filters.person && ![t.assignee_id, t.waiting_on_id, t.info_from_id].includes(filters.person)) return false
      if (filters.urgent && !t.urgent) return false
      if (filters.category && t.category_id !== filters.category) return false
      if (q && !t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) return false
      return true
    })
  }, [tasks, filters, currentUserId])

  const columns = useMemo(() => {
    const map = new Map<string, Task[]>()
    for (const c of boardColumns) map.set(c.id, [])
    for (const t of visible) map.get(columnOf(t)?.id ?? '')?.push(t)
    for (const c of boardColumns) map.set(c.id, sortColumn(c.system_status ?? statusOf(c), map.get(c.id)!, nameOf, !c.system_status))
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, profileById, boardColumns, columnOf])
  const colById = useMemo(() => new Map(boardColumns.map((c) => [c.id, c])), [boardColumns])

  const activeTask = activeId ? tasks.find((t) => t.id === activeId) : undefined

  // Pendant un glisser, ordre provisoire des colonnes : les autres cartes se décalent en direct.
  const [order, setOrder] = useState<Record<string, string[]> | null>(null)
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])
  const display = useMemo(() => {
    if (!order) return columns
    const map = new Map<string, Task[]>()
    for (const c of boardColumns) map.set(c.id, (order[c.id] ?? []).map((id) => byId.get(id)!).filter(Boolean))
    return map
  }, [order, columns, byId, boardColumns])

  // Téléphone : une colonne à la fois, avec des onglets qui suivent le défilement.
  const scroller = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLElement>(null)
  const [shownColumn, setShownColumn] = useState<string | null>(null)
  const currentColumn = boardColumns.some((c) => c.id === shownColumn) ? shownColumn : boardColumns[0]?.id

  function trackColumn() {
    const el = scroller.current
    if (!el) return
    const middle = el.getBoundingClientRect().left + el.clientWidth / 2
    const hit = [...el.querySelectorAll<HTMLElement>('[data-column]')].find((c) => c.getBoundingClientRect().right >= middle)
    if (hit) setShownColumn(hit.dataset.column!)
  }

  function showColumn(id: string) {
    scroller.current?.querySelector(`[data-column="${id}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }

  useEffect(() => {
    const bar = tabs.current
    const tab = bar?.querySelector<HTMLElement>(`[data-tab="${currentColumn}"]`)
    if (bar && tab) bar.scrollTo({ left: tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' })
  }, [currentColumn])

  const orderRef = useRef(order)
  orderRef.current = order
  // Détection de la cible : d'abord la colonne sous le pointeur (même vide), puis la carte la plus proche dans cette colonne.
  const collision: CollisionDetection = (args) => {
    const col = pointerWithin(args).find((c) => String(c.id).startsWith('col:'))
    if (col) {
      const ids = new Set(orderRef.current?.[String(col.id).slice(4)] ?? [])
      const inCol = args.droppableContainers.filter((c) => ids.has(String(c.id)))
      if (inCol.length) {
        const hit = closestCenter({ ...args, droppableContainers: inCol })
        if (hit.length) return hit
      }
      return [col]
    }
    return closestCorners(args)
  }

  function containerOf(id: string, o: Record<string, string[]>): string | undefined {
    if (id.startsWith('col:')) return id.slice(4)
    return Object.keys(o).find((k) => o[k].includes(id))
  }

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id))
    const o: Record<string, string[]> = {}
    for (const c of boardColumns) o[c.id] = (columns.get(c.id) ?? []).map((t) => t.id)
    setOrder(o)
  }

  function onDragOver(e: DragOverEvent) {
    const { active, over } = e
    if (!over || !order) return
    const activeKey = String(active.id)
    const overKey = String(over.id)
    const from = containerOf(activeKey, order)
    const to = containerOf(overKey, order)
    if (!from || !to || from === to) return
    setOrder((o) => {
      if (!o) return o
      const src = o[from].filter((id) => id !== activeKey)
      const dst = o[to].filter((id) => id !== activeKey)
      let index = dst.length
      if (!overKey.startsWith('col:')) {
        const i = dst.indexOf(overKey)
        if (i >= 0) {
          const below = active.rect.current.translated && over.rect && active.rect.current.translated.top > over.rect.top + over.rect.height / 2
          index = i + (below ? 1 : 0)
        }
      }
      dst.splice(index, 0, activeKey)
      return { ...o, [from]: src, [to]: dst }
    })
  }

  function onDragCancel() {
    setActiveId(null)
    setOrder(null)
  }

  function onDragEnd(e: DragEndEvent) {
    const o = order
    setActiveId(null)
    setOrder(null)
    const { active, over } = e
    const task = tasks.find((t) => t.id === active.id)
    if (!over || !o || !task) return
    const activeKey = String(active.id)
    const targetCol = colById.get(containerOf(activeKey, o) ?? '')
    if (!targetCol) return
    const target = targetCol.id
    const targetStatus = statusOf(targetCol)
    let ids = o[target]
    const overKey = String(over.id)
    if (!overKey.startsWith('col:') && overKey !== activeKey && ids.includes(overKey)) {
      ids = arrayMove(ids, ids.indexOf(activeKey), ids.indexOf(overKey))
    }
    const list = ids.filter((id) => id !== activeKey).map((id) => byId.get(id)!)
    let index = ids.indexOf(activeKey)
    // La carte reste dans son groupe (demandeur, ou personne attendue) ; dans le groupe,
    // une tâche urgente reste au-dessus des autres, une tâche normale en dessous des urgentes.
    const waitingCol = targetCol.system_status === 'en_attente'
    const key = groupOf(task, waitingCol)
    const inGroup = list.map((t, i) => (groupOf(t, waitingCol) === key ? i : -1)).filter((i) => i >= 0)
    if (inGroup.length && (!waitingCol || task.status === 'en_attente')) {
      const lo = inGroup[0]
      const hi = inGroup[inGroup.length - 1] + 1
      index = Math.min(Math.max(index, lo), hi)
      if (targetStatus !== 'termine') {
        const urgentCount = inGroup.filter((i) => list[i].urgent).length
        index = task.urgent ? Math.min(index, lo + urgentCount) : Math.max(index, lo + urgentCount)
      }
    }
    // Voisins de la même catégorie (urgente ou non) : l'ordre des positions ne se mélange pas entre les deux
    const same = (t?: Task) => (t && (targetStatus === 'termine' || t.urgent === task.urgent) ? t : undefined)
    const position = positionBetween(same(list[index - 1]), same(list[index]))

    if (targetCol.system_status === 'en_attente' && task.status !== 'en_attente') {
      setWait({ waiting_on_id: null, waiting_on_company: null })
      setPendingWait({ id: task.id, position })
      return
    }
    if (targetCol.system_status === 'besoin_infos' && task.status !== 'besoin_infos') {
      setInfo({ info_from_id: null, info_from_company: null })
      setQuestion('')
      setPendingInfo({ id: task.id, position })
      return
    }
    if (target === columnOf(task)?.id && Math.abs(position - task.position) < 1e-9) return
    updateTask(task.id, { ...columnPatch(targetCol), position })
  }

  function renderColumn(col: BoardColumn) {
    const list = display.get(col.id) ?? []
    const waiting = col.system_status === 'en_attente'
    const card = (t: Task) => <SortableTaskCard key={t.id} task={t} onOpen={() => onOpen(t.id)} onTrash={canTrash(t) ? () => trashTask(t.id) : undefined} onHover={(h) => setHovered((cur) => (h ? t.id : cur === t.id ? null : cur))} />
    if (!waiting) return list.map(card)
    // Colonne En attente : regroupée par « En attente de … »
    const groups: { key: string; first: Task; items: Task[] }[] = []
    for (const t of list) {
      const key = groupOf(t, waiting)
      const last = groups[groups.length - 1]
      if (last && last.key === key) last.items.push(t)
      else groups.push({ key, first: t, items: [t] })
    }
    return groups.map((g) => {
      const t = g.first
      const company = waiting ? t.waiting_on_company : null
      const personId = waiting ? t.waiting_on_id : t.created_by
      return (
        <div key={g.key + ':' + g.first.id} className="flex flex-col gap-2">
          <div className={`flex items-center gap-2 px-1.5 pt-1.5 text-[11px] font-medium ${waiting ? 'text-amber-700 dark:text-amber-400' : 'text-zinc-500 dark:text-zinc-400'}`}>
            {company ? (
              <span className="grid size-[18px] place-items-center rounded-full bg-amber-100 dark:bg-amber-500/20">
                <Building2 size={11} />
              </span>
            ) : (
              <Avatar profile={personId ? profileById.get(personId) : null} size={18} />
            )}
            {waiting ? 'En attente de' : 'Demande de'} {company ?? (nameOf(personId) || '?')}
            <span className="text-zinc-400">{g.items.length}</span>
          </div>
          {g.items.map(card)}
        </div>
      )
    })
  }

  return (
    <>
      <div className="flex h-full flex-col">
        <nav ref={tabs} data-hscroll aria-label="Colonnes" className="flex shrink-0 gap-1.5 overflow-x-auto px-4 pb-3 [scrollbar-width:none] md:hidden">
          {boardColumns.map((c) => (
            <button
              key={c.id}
              data-tab={c.id}
              aria-current={c.id === currentColumn}
              onClick={() => showColumn(c.id)}
              className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition ${
                c.id === currentColumn ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300'
              }`}
            >
              <span className="size-2 rounded-full" style={{ background: c.color }} />
              {c.name}
              <span className="tabular-nums opacity-60">{display.get(c.id)?.length ?? 0}</span>
            </button>
          ))}
        </nav>
        <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
          <div
            ref={scroller}
            data-hscroll
            onScroll={trackColumn}
            className={`flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-4 md:gap-4 md:px-6 md:pb-6 ${activeId ? '' : 'max-md:snap-x max-md:snap-mandatory'}`}
          >
            {boardColumns.map((s) => {
              const list = display.get(s.id) ?? []
              return (
                <Column key={s.id} status={s} count={list.length} onAdd={() => onAdd(s.id)} dragging={!!activeId} target={!!activeId && !!order && containerOf(activeId, order) === s.id}>
                  <SortableContext items={list.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                    {renderColumn(s)}
                  </SortableContext>
                  {list.length === 0 && <p className="px-2 py-6 text-center text-xs text-zinc-400">Aucune tâche</p>}
                </Column>
              )
            })}
          </div>
          <DragOverlay>{activeTask ? <TaskCardView task={activeTask} dragging /> : null}</DragOverlay>
        </DndContext>
      </div>

      <Modal open={!!pendingWait} onClose={() => setPendingWait(null)} title="En attente de qui ?">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const company = wait.waiting_on_company?.trim() || null
            if (!pendingWait || (!wait.waiting_on_id && !company)) return
            rememberCompany(company)
            await updateTask(pendingWait.id, { status: 'en_attente', waiting_on_id: company ? null : wait.waiting_on_id, waiting_on_company: company, position: pendingWait.position })
            setPendingWait(null)
          }}
          className="space-y-4"
        >
          <p className="text-sm text-zinc-500">Indique la personne ou l’entreprise dont on attend le retour.</p>
          <WaitingPicker autoFocus value={wait} onChange={setWait} profiles={profiles} suggested={suggestedWaiting} tasks={tasks} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setPendingWait(null)}>
              Annuler
            </button>
            <button className="btn-primary" disabled={!wait.waiting_on_id && !wait.waiting_on_company?.trim()}>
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
            if (!pendingInfo || (!info.info_from_id && !company) || (questionRequired && !question.trim())) return
            rememberCompany(company)
            await updateTask(pendingInfo.id, { status: 'besoin_infos', info_from_id: info.info_from_id, info_from_company: company, info_question: question.trim() || null, position: pendingInfo.position })
            setPendingInfo(null)
          }}
          className="space-y-4"
        >
          <InfoFromPicker personId={info.info_from_id} company={info.info_from_company} onChange={setInfo} profiles={profiles} suggested={suggestedPeople} tasks={tasks} />
          <InfoQuestion value={question} onChange={setQuestion} required={questionRequired} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setPendingInfo(null)}>
              Annuler
            </button>
            <button className="btn-primary" disabled={(!info.info_from_id && !info.info_from_company?.trim()) || (questionRequired && !question.trim())}>
              Valider
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}
