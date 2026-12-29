import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Archive, Plus, Search, SlidersHorizontal } from 'lucide-react'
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
  const [newStatus, setNewStatus] = useState<string | false>(false)
  // téléphone : les filtres sont repliés derrière un bouton
  const [showFilters, setShowFilters] = useState(false)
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
  const activeFilters = [filters.mine, filters.urgent, filters.person, filters.category, showArchive].filter(Boolean).length
  const chip = (active: boolean) =>
    `rounded-full border px-3 py-2 text-xs font-medium md:py-1 transition ${
      active
        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
        : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
    }`

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 md:px-6 md:py-4">
        <div className="relative min-w-0 flex-1 md:flex-none">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400" />
          <input
            ref={search}
            className="input py-2 pl-8 md:w-64 md:py-1.5 md:pr-10"
            placeholder="Rechercher…"
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          />
          <span className="kbd absolute top-1/2 hidden md:block right-2 -translate-y-1/2">Ctrl K</span>
        </div>
        <button
          type="button"
          className={`btn-outline relative size-10 p-0 md:hidden ${showFilters ? 'bg-zinc-100 dark:bg-zinc-800' : ''}`}
          onClick={() => setShowFilters(!showFilters)}
          aria-expanded={showFilters}
          aria-controls="filtres"
          aria-label={activeFilters ? `Filtres (${activeFilters} actifs)` : 'Filtres'}
        >
          <SlidersHorizontal size={17} />
          {activeFilters > 0 && <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-accent text-[11px] font-semibold text-white">{activeFilters}</span>}
        </button>
        {/* Sur ordinateur, « contents » garde les filtres sur la même ligne que la recherche. */}
        <div id="filtres" className={`order-1 w-full flex-wrap items-center gap-2 md:contents ${showFilters ? 'flex' : 'hidden'}`}>
          <button className={chip(filters.mine)} onClick={() => setFilters({ ...filters, mine: !filters.mine })}>
            Mes tâches
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={filters.urgent}
            onClick={() => setFilters({ ...filters, urgent: !filters.urgent })}
            className={`inline-flex items-center gap-2 rounded-full border py-2 pr-3 pl-1.5 text-xs md:py-1 font-medium transition ${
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
          <select className="input min-w-0 flex-1 basis-36 py-2 text-xs md:w-auto md:flex-none md:py-1" value={filters.person ?? ''} onChange={(e) => setFilters({ ...filters, person: e.target.value || null })}>
            <option value="">Toutes les personnes</option>
            {profiles
              .filter((p) => p.active)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
          </select>
          <select className="input min-w-0 flex-1 basis-36 py-2 text-xs md:w-auto md:flex-none md:py-1" value={filters.category ?? ''} onChange={(e) => setFilters({ ...filters, category: e.target.value || null })}>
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
        </div>
        {waitingOnMe > 0 && (
          <span className="order-2 rounded-full max-md:w-full bg-amber-50 md:order-none md:ml-2 px-3 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-600/20 ring-inset dark:bg-amber-500/10 dark:text-amber-400">
            {waitingOnMe} tâche{waitingOnMe > 1 ? 's' : ''} attend{waitingOnMe > 1 ? 'ent' : ''} ton retour
          </span>
        )}
        <button className="btn-primary h-10 md:ml-auto md:h-auto" onClick={() => setNewStatus('')} aria-label="Nouvelle tâche">
          <Plus size={15} /> <span className="hidden md:inline">Nouvelle tâche</span> <span className="ml-1 hidden rounded md:inline bg-white/15 px-1 font-mono text-[10px] dark:bg-zinc-900/10">C</span>
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {loading ? (
          <p className="px-4 text-sm md:px-6 text-zinc-500">Chargement…</p>
        ) : (
          <Board filters={filters} onOpen={setOpenId} onAdd={setNewStatus} currentUserId={profile.id} isAdmin={profile.role === 'admin'} panelOpen={!!openId || newStatus !== false} />
        )}
      </div>
      <NewTaskDialog open={newStatus !== false} onClose={() => setNewStatus(false)} initialColumn={newStatus || null} currentUserId={profile.id} />
      {openId && <TaskPanel taskId={openId} onClose={closePanel} />}
    </div>
  )
}
