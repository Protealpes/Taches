import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Archive, Plus, Search } from 'lucide-react'
import { useData } from '../lib/data'
import { useAuth } from '../lib/auth'
import { Board, type Filters } from '../components/Board'
import { NewTaskDialog } from '../components/NewTaskDialog'
import { TaskPanel } from '../components/TaskPanel'

export function BoardPage() {
  const { profile } = useAuth()
  const { profiles, categories, loading, showArchive, setShowArchive, tasks } = useData()
  const [filters, setFilters] = useState<Filters>({ mine: false, urgent: false, person: null, category: null, q: '' })
  // la tâche ouverte est dans l'adresse (?tache=…) pour que les liens des emails y mènent
  const [params, setParams] = useSearchParams()
  const openId = params.get('tache')
  const setOpenId = useCallback((id: string | null) => setParams(id ? { tache: id } : {}, { replace: true }), [setParams])
  // ?vocal=1 : raccourci « Tâche vocale » du téléphone, ouvre la création avec le micro lancé
  const vocal = params.has('vocal')
  const [newStatus, setNewStatus] = useState<string | false>(false)
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey) {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault()
          search.current?.focus()
        }
        return
      }
      if (e.key === 'c' || e.key === 'n') {
        e.preventDefault()
        setNewStatus('')
      } else if (e.key === '/') {
        e.preventDefault()
        search.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const closePanel = useCallback(() => setOpenId(null), [setOpenId])
  if (!profile) return null

  const waitingOnMe = tasks.filter((t) => (t.status === 'en_attente' && t.waiting_on_id === profile.id) || (t.status === 'besoin_infos' && t.info_from_id === profile.id)).length
  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs font-medium transition ${
      active
        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
        : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
    }`

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 px-6 py-4">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400" />
          <input
            ref={search}
            className="input w-64 py-1.5 pr-10 pl-8"
            placeholder="Rechercher…"
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          />
          <span className="kbd absolute top-1/2 right-2 -translate-y-1/2">Ctrl K</span>
        </div>
        <button className={chip(filters.mine)} onClick={() => setFilters({ ...filters, mine: !filters.mine })}>
          Mes tâches
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={filters.urgent}
          onClick={() => setFilters({ ...filters, urgent: !filters.urgent })}
          className={`inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1.5 text-xs font-medium transition ${
            filters.urgent
              ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-400'
              : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
          }`}
          title="Afficher uniquement les tâches urgentes"
        >
          <span className={`h-4 w-7 rounded-full p-0.5 transition ${filters.urgent ? 'bg-red-500' : 'bg-zinc-200 dark:bg-zinc-700'}`}>
            <span className={`block size-3 rounded-full bg-white shadow transition ${filters.urgent ? 'translate-x-3' : ''}`} />
          </span>
          Urgentes seulement
        </button>
        <select className="input w-auto py-1 text-xs" value={filters.person ?? ''} onChange={(e) => setFilters({ ...filters, person: e.target.value || null })}>
          <option value="">Toutes les personnes</option>
          {profiles
            .filter((p) => p.active)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
              </option>
            ))}
        </select>
        <select className="input w-auto py-1 text-xs" value={filters.category ?? ''} onChange={(e) => setFilters({ ...filters, category: e.target.value || null })}>
          <option value="">Toutes les catégories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button className={chip(showArchive)} onClick={() => setShowArchive(!showArchive)} title="Afficher les tâches terminées depuis plus de 14 jours">
          <Archive size={12} className="mr-1 -mt-0.5 inline" />
          Archives
        </button>
        {waitingOnMe > 0 && (
          <span className="ml-2 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-600/20 ring-inset dark:bg-amber-500/10 dark:text-amber-400">
            {waitingOnMe} tâche{waitingOnMe > 1 ? 's' : ''} attend{waitingOnMe > 1 ? 'ent' : ''} ton retour
          </span>
        )}
        <button className="btn-primary ml-auto" onClick={() => setNewStatus('')}>
          <Plus size={15} /> Nouvelle tâche <span className="ml-1 rounded bg-white/15 px-1 font-mono text-[10px] dark:bg-zinc-900/10">C</span>
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {loading ? (
          <p className="px-6 text-sm text-zinc-500">Chargement…</p>
        ) : (
          <Board filters={filters} onOpen={setOpenId} onAdd={setNewStatus} currentUserId={profile.id} isAdmin={profile.role === 'admin'} panelOpen={!!openId || newStatus !== false} />
        )}
      </div>
      <NewTaskDialog
        dictate={vocal}
        open={newStatus !== false || vocal}
        onClose={() => {
          setNewStatus(false)
          if (vocal) setOpenId(null)
        }}
        initialColumn={newStatus || null}
        currentUserId={profile.id}
      />
      {openId && <TaskPanel taskId={openId} onClose={closePanel} />}
    </div>
  )
}
