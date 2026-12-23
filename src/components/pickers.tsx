import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import type { BoardColumn, Category, Profile, Task } from '../lib/types'
import { Avatar } from './ui'

const pill = (active: boolean) =>
  `inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition select-none ${
    active
      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
      : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
  }`

export function StatusPills({ value, onChange, columns }: { value: string | undefined; onChange: (c: BoardColumn) => void; columns: BoardColumn[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {columns.map((s) => (
        <button type="button" key={s.id} className={pill(value === s.id)} onClick={() => onChange(s)}>
          <span className="size-1.5 rounded-full" style={{ background: s.color }} />
          {s.name}
        </button>
      ))}
    </div>
  )
}

export function CategoryChips({ value, onChange, categories }: { value: string | null; onChange: (id: string | null) => void; categories: Category[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {categories.map((c) => (
        <button type="button" key={c.id} className={pill(value === c.id)} onClick={() => onChange(value === c.id ? null : c.id)}>
          <span className="size-1.5 rounded-full" style={{ background: c.color }} />
          {c.name}
        </button>
      ))}
    </div>
  )
}

/** Deux suggestions : la personne la plus récemment assignée par moi, puis la plus fréquente. */
export function useSuggestedPeople(tasks: Task[], profiles: Profile[], me: string, field: 'assignee_id' | 'waiting_on_id' = 'assignee_id') {
  return useMemo(() => {
    const active = new Map(profiles.filter((p) => p.active).map((p) => [p.id, p]))
    const mine = tasks.filter((t) => t.created_by === me && t[field] && active.has(t[field]!)).sort((a, b) => b.created_at.localeCompare(a.created_at))
    const out: string[] = []
    if (mine[0]) out.push(mine[0][field]!)
    const counts = new Map<string, number>()
    for (const t of mine) counts.set(t[field]!, (counts.get(t[field]!) ?? 0) + 1)
    const frequent = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id).find((id) => !out.includes(id))
    if (frequent) out.push(frequent)
    for (const id of [me, ...active.keys()]) {
      if (out.length >= 2) break
      if (active.has(id) && !out.includes(id)) out.push(id)
    }
    return out.map((id) => active.get(id)!).filter(Boolean)
  }, [tasks, profiles, me, field])
}

export function PersonPicker({
  value,
  onChange,
  profiles,
  suggested,
  placeholder = 'Rechercher une personne…',
  allowNone = true,
  autoFocus,
}: {
  value: string | null
  onChange: (id: string | null) => void
  profiles: Profile[]
  suggested: Profile[]
  placeholder?: string
  allowNone?: boolean
  autoFocus?: boolean
}) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [hl, setHl] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const selected = profiles.find((p) => p.id === value) ?? null

  const results = useMemo(() => {
    const n = q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    return profiles
      .filter((p) => p.active)
      .filter((p) => !n || `${p.full_name} ${p.email}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(n))
      .slice(0, 8)
  }, [q, profiles])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  function pick(id: string | null) {
    onChange(id)
    setQ('')
    setOpen(false)
  }

  const chips = [...suggested]
  if (selected && !chips.some((p) => p.id === selected.id)) chips.push(selected)

  return (
    <div className="flex flex-wrap items-center gap-1.5" ref={box}>
      {chips.map((p) => (
        <button type="button" key={p.id} className={`${pill(value === p.id)} py-1 pl-1`} onClick={() => pick(value === p.id && allowNone ? null : p.id)}>
          <Avatar profile={p} size={20} />
          {p.full_name}
          {value === p.id && <Check size={12} />}
        </button>
      ))}
      <div className="relative min-w-44 flex-1">
        <Search size={13} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-zinc-400" />
        <input
          autoFocus={autoFocus}
          className="input py-1.5 pl-7 text-xs"
          placeholder={placeholder}
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setOpen(true)
            setHl(0)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setHl((h) => Math.min(h + 1, results.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setHl((h) => Math.max(h - 1, 0))
            } else if (e.key === 'Enter' && open && results[hl]) {
              e.preventDefault()
              pick(results[hl]!.id)
            } else if (e.key === 'Escape' && open) {
              e.stopPropagation()
              setOpen(false)
            }
          }}
        />
        {open && (
          <ul className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-800 dark:bg-zinc-900">
            {results.length === 0 && <li className="px-2 py-1.5 text-xs text-zinc-400">Aucun résultat</li>}
            {results.map((p, i) => (
              <li key={p.id}>
                <button
                  type="button"
                  onMouseEnter={() => setHl(i)}
                  onClick={() => pick(p.id)}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs ${i === hl ? 'bg-zinc-100 dark:bg-zinc-800' : ''}`}
                >
                  <Avatar profile={p} size={20} />
                  <span className="font-medium">{p.full_name}</span>
                  <span className="truncate text-zinc-400">{p.email}</span>
                  {value === p.id && <Check size={12} className="ml-auto" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {allowNone && value && (
        <button type="button" className="btn-ghost p-1" title="Retirer" onClick={() => pick(null)}>
          <X size={14} />
        </button>
      )}
    </div>
  )
}

const COMPANIES_KEY = 'taches:entreprises'
export function rememberCompany(name: string | null) {
  if (!name?.trim()) return
  const list = JSON.parse(localStorage.getItem(COMPANIES_KEY) ?? '[]') as string[]
  localStorage.setItem(COMPANIES_KEY, JSON.stringify([name.trim(), ...list.filter((c) => c !== name.trim())].slice(0, 30)))
}

/** « Besoin d'infos » : à qui on demande, une personne de l'équipe ou une entreprise extérieure. */
export function InfoFromPicker({
  personId,
  company,
  onChange,
  profiles,
  suggested,
  tasks,
  onCompanyBlur,
  autoFocus,
}: {
  personId: string | null
  company: string | null
  onChange: (v: { info_from_id: string | null; info_from_company: string | null }) => void
  profiles: Profile[]
  suggested: Profile[]
  tasks: Task[]
  onCompanyBlur?: () => void
  autoFocus?: boolean
}) {
  const [mode, setMode] = useState<'person' | 'company'>(company ? 'company' : 'person')
  const companies = useMemo(() => {
    const stored = JSON.parse(localStorage.getItem(COMPANIES_KEY) ?? '[]') as string[]
    return [...new Set([...stored, ...tasks.flatMap((t) => [t.info_from_company, t.waiting_on_company]).filter((c): c is string => !!c)])]
  }, [tasks])
  return (
    <div className="space-y-2">
      <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 text-xs dark:bg-zinc-800">
        {(['person', 'company'] as const).map((m) => (
          <button
            type="button"
            key={m}
            onClick={() => setMode(m)}
            className={`rounded-md px-2.5 py-1 font-medium transition ${mode === m ? 'bg-white shadow-sm dark:bg-zinc-900' : 'text-zinc-500'}`}
          >
            {m === 'person' ? 'Une personne de l’équipe' : 'Une entreprise'}
          </button>
        ))}
      </div>
      {mode === 'person' ? (
        <PersonPicker autoFocus={autoFocus} value={personId} onChange={(id) => onChange({ info_from_id: id, info_from_company: null })} profiles={profiles} suggested={suggested} allowNone={false} />
      ) : (
        <>
          <input
            className="input py-1.5 text-sm"
            list="entreprises"
            placeholder="Nom de l’entreprise (fournisseur, transporteur…)"
            maxLength={120}
            value={company ?? ''}
            onChange={(e) => onChange({ info_from_id: null, info_from_company: e.target.value })}
            onBlur={() => {
              rememberCompany(company)
              onCompanyBlur?.()
            }}
          />
          <datalist id="entreprises">
            {companies.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </>
      )}
    </div>
  )
}

/** Question / information demandée pour une tâche en « Besoin d'infos ». */
export function InfoQuestion({ value, onChange, onBlur, required, autoFocus }: { value: string; onChange: (v: string) => void; onBlur?: () => void; required?: boolean; autoFocus?: boolean }) {
  return (
    <div className="mt-3">
      <span className="label text-violet-700 dark:text-violet-400">Question / ce qui est demandé{required ? '' : ' (facultatif, la description suffit)'}</span>
      <textarea
        className="input min-h-16 resize-y py-1.5 text-sm"
        rows={2}
        maxLength={2000}
        autoFocus={autoFocus}
        placeholder="Ex. : Quel visuel valider pour la newsletter de janvier ?"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
    </div>
  )
}

export type Waiting = { waiting_on_id: string | null; waiting_on_company: string | null }

/** « En attente de » : une personne de l'équipe ou une entreprise. */
export function WaitingPicker(props: Omit<Parameters<typeof InfoFromPicker>[0], 'personId' | 'company' | 'onChange'> & { value: Waiting; onChange: (v: Waiting) => void }) {
  const { value, onChange, ...rest } = props
  return <InfoFromPicker {...rest} personId={value.waiting_on_id} company={value.waiting_on_company} onChange={(v) => onChange({ waiting_on_id: v.info_from_id, waiting_on_company: v.info_from_company })} />
}
