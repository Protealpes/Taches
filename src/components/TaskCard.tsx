import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  MessageSquare,
  Trash2,
} from "lucide-react";
import type { Task } from "../lib/types";
import { useData } from "../lib/data";
import { useAuth } from "../lib/auth";
import { Avatar, CategoryBadge, UrgentBadge } from "./ui";
import { formatDate, isOverdue } from "../lib/constants";

export function TaskCardView({
  task,
  onOpen,
  dragging,
  commentCount,
}: {
  task: Task;
  onOpen?: () => void;
  dragging?: boolean;
  commentCount?: number;
}) {
  const { profileById, categoryById } = useData();
  const assignee = task.assignee_id ? profileById.get(task.assignee_id) : null;
  const creator = task.created_by ? profileById.get(task.created_by) : null;
  const { profile: me } = useAuth();
  const category = task.category_id ? categoryById.get(task.category_id) : null;
  const overdue = isOverdue(task.due_date, task.status);
  const done = task.status === "termine";

  return (
    <div
      onClick={onOpen}
      className={`group cursor-pointer rounded-lg border p-3 text-left transition ${done ? "bg-zinc-50 dark:bg-zinc-900/60" : "bg-white dark:bg-zinc-900"} ${
        task.urgent && !done
          ? // tâche urgente : contour rouge bien visible
            "border-red-500 ring-1 ring-red-500 dark:border-red-500 dark:ring-red-500"
          : "border-zinc-200/80 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700"
      } ${dragging ? "rotate-1 shadow-xl shadow-zinc-950/10" : "shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:shadow-sm"}`}
    >
      {(task.created_by !== me?.id || (task.urgent && !done) || category) && (
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
          {/* « Demande de … » seulement quand la tâche vient de quelqu'un d'autre */}
          {task.created_by !== me?.id && (
            <span className="truncate">
              Demande de {creator ? creator.full_name.split(/\s+/)[0] : "—"}
            </span>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {task.urgent && !done && <UrgentBadge />}
            <CategoryBadge category={category} />
          </div>
        </div>
      )}
      <p
        className={`text-[13px] leading-snug font-medium ${done ? "text-zinc-500 dark:text-zinc-400" : ""}`}
      >
        {done && (
          <CheckCircle2
            size={13}
            className="mr-1 -mt-0.5 inline text-emerald-500"
          />
        )}
        {task.title}
      </p>
      {task.status === "besoin_infos" &&
        (task.info_from_id || task.info_from_company) && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-violet-700 dark:text-violet-400">
            {task.info_from_company ? (
              <Building2 size={12} />
            ) : (
              <Avatar profile={profileById.get(task.info_from_id!)} size={16} />
            )}
            Infos demandées à{" "}
            {task.info_from_company ??
              profileById.get(task.info_from_id!)?.full_name}
          </p>
        )}
      {task.status === "besoin_infos" && task.info_question && (
        <p className="mt-1 line-clamp-2 rounded-md bg-violet-50 px-2 py-1 text-[11px] text-violet-900 italic dark:bg-violet-500/10 dark:text-violet-200">
          « {task.info_question} »
        </p>
      )}
      <div className="mt-2.5 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
        {task.due_date && (
          <span
            className={`inline-flex items-center gap-1 ${overdue ? "font-medium text-red-600 dark:text-red-400" : ""}`}
          >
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
        {/* À qui est assignée la tâche, en bas à droite */}
        {assignee ? (
          <span
            className="ml-auto inline-flex max-w-[60%] items-center gap-1.5 rounded-full bg-zinc-100 py-0.5 pr-2 pl-0.5 font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            title={`Assignée à ${assignee.full_name}`}
          >
            <Avatar profile={assignee} size={18} />
            <span className="truncate">
              {assignee.full_name.split(/\s+/)[0]}
            </span>
          </span>
        ) : (
          <span className="ml-auto rounded-full border border-dashed border-zinc-300 px-2 py-0.5 text-zinc-400 dark:border-zinc-700">
            Non assignée
          </span>
        )}
      </div>
    </div>
  );
}

export function SortableTaskCard({
  task,
  onOpen,
  onTrash,
  onHover,
}: {
  task: Task;
  onOpen: () => void;
  onTrash?: () => void;
  onHover?: (h: boolean) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, data: { task } });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      className="group/card relative pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
    >
      {isDragging ? (
        <div className="rounded-lg border-2 border-dashed border-zinc-400 bg-white/60 dark:border-zinc-500 dark:bg-zinc-900/40">
          <div className="invisible">
            <TaskCardView task={task} />
          </div>
        </div>
      ) : (
        <TaskCardView task={task} onOpen={onOpen} />
      )}
      {onTrash && !isDragging && (
        <button
          type="button"
          title="Mettre à la corbeille (touche Suppr)"
          className="absolute top-1.5 right-1.5 rounded-md bg-white/90 p-1 text-zinc-400 opacity-0 pointer-coarse:hidden shadow-sm ring-1 ring-zinc-200 transition group-hover/card:opacity-100 hover:text-red-600 dark:bg-zinc-900/90 dark:ring-zinc-700"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onTrash();
          }}
        >
          <Trash2 size={13} />
        </button>
      )}
    </div>
  );
}
