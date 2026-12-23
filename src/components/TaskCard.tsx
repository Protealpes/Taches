import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Building2, CalendarDays, CheckCircle2, MessageSquare, Trash2 } from 'lucide-react'
import type { Task } from '../lib/types'
import { useData } from '../lib/data'
import { Avatar, CategoryBadge, UrgentBadge } from './ui'
import { formatDate, isOverdue } from '../lib/constants'

export function TaskCardView({ task, onOpen, dragging, commentCount, showCreator }: { task: Task; onOpen?: () => void; dragging?: boolean; commentCount?: number; showCreator?: boolean }) {
  const { profileById, categoryById } = useData()
  const assignee = task.assignee_id ? profileById.get(task.assignee_id) : null
  const category = task.category_id ? categoryById.get(task.category_id) : null
  const overdue = isOverdue(task.due_date, task.status)
  const done = task.status === 'termine'

  return (
    <div
      onClick={onOpen}
      className={`group cursor-pointer rounded-lg border p-3 text-left transition ${done ? 'bg-zinc-50 dark:bg-zinc-900/60' : 'bg-white dark:bg-zinc-900'} ${
        task.urgent && !done ? 'border-red-200 dark:border-red-500/30' : 'border-zinc-200/80 dark:border-zinc-800'
      } ${dragging ? 'rotate-1 shadow-xl shadow-zinc-950/10' : 'shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-zinc-300 hover:shadow-sm dark:hover:border-zinc-700'}`}
    >
      <div className="mb-2 flex items-start gap-1.5">
        <div className="flex min-h-5 flex-1 flex-wrap items-center gap-1.5">
          {task.urgent && !done && <UrgentBadge />}
          <CategoryBadge category={category} />
        </div>
        {/* À qui est destinée la tâche, visible d'un coup d'œil */}
        {assignee ? (
          <span className="inline-flex max-w-[55%] shrink-0 items-center gap-1.5 rounded-full bg-zinc-100 py-0.5 pr-2 pl-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200" title={`Assignée à ${assignee.full_name}`}>
            <Avatar profile={assignee} size={18} />
            <span className="truncate">{assignee.full_name.split(/\s+/)[0]}</span>
          </span>
        ) : (
          <span className="shrink-0 rounded-full border border-dashed border-zinc-300 px-2 py-0.5 text-[11px] text-zinc-400 dark:border-zinc-700">Non assignée</span>
        )}
      </div>
      <p className={`text-[13px] leading-snug font-medium ${done ? 'text-zinc-500 dark:text-zinc-400' : ''}`}>
        {done && <CheckCircle2 size={13} className="mr-1 -mt-0.5 inline text-emerald-500" />}
        {task.title}
      </p>
      {task.status === 'besoin_infos' && (task.info_from_id || task.info_from_company) && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-violet-700 dark:text-violet-400">
          {task.info_from_company ? <Building2 size={12} /> : <Avatar profile={profileById.get(task.info_from_id!)} size={16} />}
          Infos demandées à {task.info_from_company ?? profileById.get(task.info_from_id!)?.full_name}
        </p>
      )}
      {task.status === 'besoin_infos' && task.info_question && (
        <p className="mt-1 line-clamp-2 rounded-md bg-violet-50 px-2 py-1 text-[11px] text-violet-900 italic dark:bg-violet-500/10 dark:text-violet-200">« {task.info_question} »</p>
      )}
      {showCreator && task.created_by && (
        <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">Demande de {profileById.get(task.created_by)?.full_name ?? '?'}</p>
      )}
      {(task.due_date || !!commentCount) && (
        <div className="mt-2.5 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          {task.due_date && (
            <span className={`inline-flex items-center gap-1 ${overdue ? 'font-medium text-red-600 dark:text-red-400' : ''}`}>
              <CalendarDays size={12} />
              {formatDate(task.due_date)}
            </span>
          )}
          {!!commentCount && (
            <span className="inline-flex items-center gap-1">
              <MessageSquare size={12} />
              {commentCount}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

export function SortableTaskCard({ task, onOpen, onTrash, onHover, showCreator }: { task: Task; onOpen: () => void; onTrash?: () => void; onHover?: (h: boolean) => void; showCreator?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, data: { task } })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      className="group/card relative"
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
    >
      {isDragging ? (
        <div className="rounded-lg border-2 border-dashed border-zinc-400 bg-white/60 dark:border-zinc-500 dark:bg-zinc-900/40">
          <div className="invisible">
            <TaskCardView task={task} showCreator={showCreator} />
          </div>
        </div>
      ) : (
        <TaskCardView task={task} onOpen={onOpen} showCreator={showCreator} />
      )}
      {onTrash && !isDragging && (
        <button
          type="button"
          title="Mettre à la corbeille (touche Suppr)"
          className="absolute right-2 bottom-2 rounded-md bg-white/90 p-1 text-zinc-400 opacity-0 shadow-sm ring-1 ring-zinc-200 transition group-hover/card:opacity-100 hover:text-red-600 dark:bg-zinc-900/90 dark:ring-zinc-700"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onTrash()
          }}
        >
          <Trash2 size={13} />
        </button>
      )}
    </div>
  )
}
