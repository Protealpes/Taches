import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { supabase } from './supabase'
import type { BoardColumn, Category, Profile, Task } from './types'
import { ARCHIVE_AFTER_DAYS } from './constants'

interface DataState {
  tasks: Task[]
  profiles: Profile[]
  categories: Category[]
  columns: BoardColumn[]
  columnOf: (t: Pick<Task, 'status' | 'column_id'>) => BoardColumn | undefined
  loading: boolean
  error: string | null
  showArchive: boolean
  setShowArchive: (v: boolean) => void
  profileById: Map<string, Profile>
  categoryById: Map<string, Category>
  createTask: (t: Partial<Task>) => Promise<Task | null>
  updateTask: (id: string, patch: Partial<Task>) => Promise<boolean>
  deleteTask: (id: string) => Promise<boolean>
  trashTask: (id: string) => Promise<boolean>
  restoreTask: (id: string) => Promise<boolean>
  reloadPeople: () => Promise<void>
}

const DataContext = createContext<DataState | null>(null)

function upsert<T extends { id: string }>(list: T[], item: T) {
  const i = list.findIndex((x) => x.id === item.id)
  if (i === -1) return [...list, item]
  const copy = list.slice()
  copy[i] = item
  return copy
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [columns, setColumns] = useState<BoardColumn[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showArchive, setShowArchive] = useState(false)

  const loadTasks = useCallback(async () => {
    let q = supabase.from('tasks').select('*').is('deleted_at', null).order('position')
    if (!showArchive) {
      const since = new Date(Date.now() - ARCHIVE_AFTER_DAYS * 86400000).toISOString()
      q = q.or(`status.neq.termine,completed_at.gte.${since}`)
    }
    const { data, error } = await q
    if (error) setError(error.message)
    else setTasks(data as Task[])
  }, [showArchive])

  const reloadPeople = useCallback(async () => {
    const [p, c, k] = await Promise.all([
      supabase.from('profiles').select('*').order('full_name'),
      supabase.from('categories').select('*').order('position'),
      supabase.from('board_columns').select('*').order('position'),
    ])
    if (k.data) setColumns(k.data as BoardColumn[])
    if (p.data) setProfiles(p.data as Profile[])
    if (c.data) setCategories(c.data as Category[])
  }, [])

  useEffect(() => {
    Promise.all([loadTasks(), reloadPeople()]).finally(() => setLoading(false))
  }, [loadTasks, reloadPeople])

  useEffect(() => {
    const channel = supabase
      .channel('board')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, (payload) => {
        if (payload.eventType === 'DELETE') setTasks((l) => l.filter((t) => t.id !== (payload.old as Task).id))
        else if ((payload.new as Task).deleted_at) setTasks((l) => l.filter((t) => t.id !== (payload.new as Task).id))
        else setTasks((l) => upsert(l, payload.new as Task))
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => reloadPeople())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, () => reloadPeople())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'board_columns' }, () => {
        reloadPeople()
        loadTasks()
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [reloadPeople, loadTasks])

  const createTask = useCallback(async (t: Partial<Task>) => {
    const { data: u } = await supabase.auth.getUser()
    const { data, error } = await supabase
      .from('tasks')
      .insert({ ...t, created_by: u.user?.id })
      .select()
      .single()
    if (error) {
      setError(error.message)
      return null
    }
    setTasks((l) => upsert(l, data as Task))
    setSaved('Tâche ajoutée')
    setSavedAt(Date.now())
    return data as Task
  }, [])

  const updateTask = useCallback(async (id: string, patch: Partial<Task>) => {
    // Choisir un statut sans préciser de colonne ramène la tâche dans la colonne de base de ce statut.
    if ('status' in patch && !('column_id' in patch)) patch = { ...patch, column_id: null }
    let previous: Task | undefined
    setTasks((l) => {
      previous = l.find((t) => t.id === id)
      return l.map((t) => (t.id === id ? { ...t, ...patch } : t))
    })
    // Pas de « select » dans la même requête : un membre qui confie la tâche à quelqu'un d'autre
    // peut ne plus avoir le droit de la voir ensuite.
    const { error } = await supabase.from('tasks').update(patch).eq('id', id)
    if (error) {
      setError(error.message)
      if (previous) setTasks((l) => upsert(l, previous!))
      return false
    }
    const { data } = await supabase.from('tasks').select('*').eq('id', id).maybeSingle()
    setTasks((l) => (data ? upsert(l, data as Task) : l.filter((t) => t.id !== id)))
    setSaved('Enregistré')
    setSavedAt(Date.now())
    return true
  }, [])

  const [undo, setUndo] = useState<{ id: string; title: string } | null>(null)
  const [savedAt, setSavedAt] = useState(0)
  const [saved, setSaved] = useState('')
  useEffect(() => {
    if (!savedAt) return
    const t = setTimeout(() => setSavedAt(0), 1600)
    return () => clearTimeout(t)
  }, [savedAt])

  const trashTask = useCallback(async (id: string) => {
    let removed: Task | undefined
    setTasks((l) => {
      removed = l.find((t) => t.id === id)
      return l.filter((t) => t.id !== id)
    })
    const { error } = await supabase.from('tasks').update({ deleted_at: new Date().toISOString() }).eq('id', id)
    if (error) {
      setError(error.message)
      if (removed) setTasks((l) => upsert(l, removed!))
      return false
    }
    setUndo({ id, title: removed?.title ?? '' })
    return true
  }, [])

  const restoreTask = useCallback(async (id: string) => {
    const { data, error } = await supabase.from('tasks').update({ deleted_at: null }).eq('id', id).select().single()
    if (error) {
      setError(error.message)
      return false
    }
    setTasks((l) => upsert(l, data as Task))
    setUndo((u) => (u?.id === id ? null : u))
    return true
  }, [])

  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 8000)
    return () => clearTimeout(t)
  }, [undo])

  const deleteTask = useCallback(async (id: string) => {
    const { error } = await supabase.from('tasks').delete().eq('id', id)
    if (error) {
      setError(error.message)
      return false
    }
    setTasks((l) => l.filter((t) => t.id !== id))
    return true
  }, [])

  const profileById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles])
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const columnOf = useCallback(
    (t: Pick<Task, 'status' | 'column_id'>) => (t.column_id && columns.find((c) => c.id === t.column_id)) || columns.find((c) => c.system_status === t.status),
    [columns],
  )

  return (
    <DataContext.Provider
      value={{ tasks, profiles, categories, columns, columnOf, loading, error, showArchive, setShowArchive, profileById, categoryById, createTask, updateTask, deleteTask, trashTask, restoreTask, reloadPeople }}
    >
      {children}
      {undo && (
        <div className="fixed bottom-4 left-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-4 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm text-white shadow-lg dark:bg-white dark:text-zinc-900">
          <span className="max-w-72 min-w-0 truncate">« {undo.title} » mise à la corbeille</span>
          <button className="font-semibold underline-offset-2 hover:underline" onClick={() => restoreTask(undo.id)}>
            Annuler
          </button>
        </div>
      )}
      {!!savedAt && !undo && !error && (
        <div key={savedAt} role="status" className="fixed right-4 bottom-4 z-50 flex animate-[fadein_.15s_ease-out] items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-medium text-emerald-700 shadow-lg ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-emerald-400 dark:ring-zinc-800">
          <CheckCircle2 size={14} /> {saved}
        </div>
      )}
      {error && (
        <div className="fixed bottom-4 left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg bg-red-600 px-4 py-2 text-sm text-white shadow-lg" onClick={() => setError(null)}>
          {error}
        </div>
      )}
    </DataContext.Provider>
  )
}

export function useData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('DataProvider manquant')
  return ctx
}
