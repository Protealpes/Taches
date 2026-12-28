export type Status = 'a_faire' | 'en_cours' | 'besoin_infos' | 'en_attente' | 'termine'
export type Role = 'admin' | 'membre'

export interface Profile {
  id: string
  full_name: string
  email: string
  role: Role
  active: boolean
  color: string
  created_at: string
  notify_assigned: boolean
  notify_waiting: boolean
  notify_reply: boolean
  notify_comment: boolean
  notify_change: boolean
  notify_overdue: boolean
  notify_my_tasks: boolean
  notify_my_tasks_done: boolean
}

export interface Category {
  id: string
  name: string
  color: string
  position: number
}

export interface BoardColumn {
  id: string
  name: string
  color: string
  position: number
  /** Colonne de base liée à un statut ; null = colonne créée par un admin */
  system_status: Status | null
  /** Statut appliqué aux tâches d'une colonne créée */
  base_status: Status
}

export interface Task {
  id: string
  title: string
  description: string
  status: Status
  urgent: boolean
  assignee_id: string | null
  waiting_on_id: string | null
  waiting_on_company: string | null
  info_from_id: string | null
  info_from_company: string | null
  info_question: string | null
  created_by: string | null
  category_id: string | null
  column_id: string | null
  due_date: string | null
  position: number
  completed_at: string | null
  deleted_at: string | null
  deleted_by: string | null
  created_at: string
  updated_at: string
}

export interface Comment {
  id: string
  task_id: string
  author_id: string | null
  body: string
  created_at: string
}

export interface Activity {
  id: number
  task_id: string
  actor_id: string | null
  kind: string
  from_value: string | null
  to_value: string | null
  created_at: string
}

export interface Attachment {
  id: string
  task_id: string
  path: string
  name: string
  mime: string | null
  size: number | null
  inline: boolean
  uploaded_by: string | null
  created_at: string
}
