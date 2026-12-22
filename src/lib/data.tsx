import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import type { Category, Profile, Task } from './types'
import { ARCHIVE_AFTER_DAYS } from './constants'

interface DataState {
  tasks: Task[]
  profiles: Profile[]
  categories: Category[]
  loading: boolean
  error: string | null
  showArchive: boolean
  setShowArchive: (v: boolean) => void
  profileById: Map<string, Profile>
  categoryById: Map<string, Category>
  createTask: (t: Partial<Task>) => Promise<Task | null>
  updateTask: (id: string, patch: Partial<Task>) => Promise<boolean>
  deleteTask: (id: string) => Promise<boolean>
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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showArchive, setShowArchive] = useState(false)

  const loadTasks = useCallback(async () => {
    let q = supabase.from('tasks').select('*').order('position')
    if (!showArchive) {
      const since = new Date(Date.now() - ARCHIVE_AFTER_DAYS * 86400000).toISOString()
      q = q.or(`status.neq.termine,completed_at.gte.${since}`)
    }
    const { data, error } = await q
    if (error) setError(error.message)
    else setTasks(data as Task[])
  }, [showArchive])

  const reloadPeople = useCallback(async () => {
    const [p, c] = await Promise.all([
      supabase.from('profiles').select('*').order('full_name'),
      supabase.from('categories').select('*').order('position'),
    ])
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
        else setTasks((l) => upsert(l, payload.new as Task))
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => reloadPeople())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, () => reloadPeople())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [reloadPeople])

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
    return data as Task
  }, [])

  const updateTask = useCallback(async (id: string, patch: Partial<Task>) => {
    let previous: Task | undefined
    setTasks((l) => {
      previous = l.find((t) => t.id === id)
      return l.map((t) => (t.id === id ? { ...t, ...patch } : t))
    })
    const { data, error } = await supabase.from('tasks').update(patch).eq('id', id).select().single()
    if (error) {
      setError(error.message)
      if (previous) setTasks((l) => upsert(l, previous!))
      return false
    }
    setTasks((l) => upsert(l, data as Task))
    return true
  }, [])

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

  return (
    <DataContext.Provider
      value={{ tasks, profiles, categories, loading, error, showArchive, setShowArchive, profileById, categoryById, createTask, updateTask, deleteTask, reloadPeople }}
    >
      {children}
      {error && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-red-600 px-4 py-2 text-sm text-white shadow-lg" onClick={() => setError(null)}>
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
