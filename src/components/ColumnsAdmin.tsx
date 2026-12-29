import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Lock, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { BoardColumn, Status } from '../lib/types'

const BASES: { id: Status; label: string }[] = [
  { id: 'a_faire', label: 'À faire' },
  { id: 'en_cours', label: 'En cours' },
  { id: 'termine', label: 'Terminé' },
]

function NameInput({ col, onSave }: { col: BoardColumn; onSave: (name: string) => void }) {
  const [v, setV] = useState(col.name)
  useEffect(() => setV(col.name), [col.name])
  return (
    <input
      className="input h-8 min-w-24 flex-1 py-1 font-medium"
      value={v}
      maxLength={40}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => (v.trim() && v.trim() !== col.name ? onSave(v.trim()) : setV(col.name))}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

export function ColumnsAdmin({ run, busy }: { run: (fn: () => Promise<void>) => Promise<void>; busy: boolean }) {
  const { columns, tasks, columnOf } = useData()
  const [form, setForm] = useState({ name: '', color: '#0ea5e9', base: 'en_cours' as Status })

  const update = (id: string, patch: Partial<BoardColumn>) => run(async () => void (await supabase.from('board_columns').update(patch).eq('id', id).throwOnError()))

  function move(i: number, dir: -1 | 1) {
    const a = columns[i]
    const b = columns[i + dir]
    if (!a || !b) return
    run(async () => {
      await supabase.from('board_columns').update({ position: b.position }).eq('id', a.id).throwOnError()
      await supabase.from('board_columns').update({ position: a.position }).eq('id', b.id).throwOnError()
    })
  }

  function remove(c: BoardColumn) {
    const n = tasks.filter((t) => columnOf(t)?.id === c.id).length
    const back = columns.find((x) => x.system_status === c.base_status)?.name ?? ''
    const msg = n ? `Supprimer la colonne « ${c.name} » ? Ses ${n} tâche(s) retourneront dans « ${back} ».` : `Supprimer la colonne « ${c.name} » ?`
    if (!confirm(msg)) return
    run(async () => void (await supabase.from('board_columns').delete().eq('id', c.id).throwOnError()))
  }

  function add(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) return
    // Nouvelle colonne placée juste avant « Terminé »
    const done = columns.findIndex((c) => c.system_status === 'termine')
    const after = done >= 0 ? columns[done] : undefined
    const before = done > 0 ? columns[done - 1] : columns[columns.length - 1]
    const position = after && before ? (before.position + after.position) / 2 : (before?.position ?? 0) + 1024
    run(async () => {
      await supabase.from('board_columns').insert({ name: form.name.trim(), color: form.color, base_status: form.base, position }).throwOnError()
      setForm({ ...form, name: '' })
    })
  }

  return (
    <section>
      <h2 className="text-lg font-semibold tracking-tight">Colonnes du tableau</h2>
      <p className="mb-4 text-sm text-zinc-500">
        Renomme, recolore ou réordonne les colonnes, et ajoute les tiennes. Une colonne créée se comporte comme « À faire », « En cours » ou « Terminé » (pour les filtres, les emails et
        l’archivage). Les 5 colonnes de base ne peuvent pas être supprimées.
      </p>
      <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
        {columns.map((c, i) => {
          const count = tasks.filter((t) => columnOf(t)?.id === c.id).length
          return (
            <div key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-2 sm:flex-nowrap">
              <div className="flex">
                <button className="btn-ghost p-1" disabled={i === 0 || busy} onClick={() => move(i, -1)} title="Déplacer à gauche">
                  <ArrowLeft size={14} />
                </button>
                <button className="btn-ghost p-1" disabled={i === columns.length - 1 || busy} onClick={() => move(i, 1)} title="Déplacer à droite">
                  <ArrowRight size={14} />
                </button>
              </div>
              <input
                type="color"
                className="h-8 w-9 shrink-0 cursor-pointer rounded-md border border-zinc-200 bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
                value={c.color}
                onChange={(e) => update(c.id, { color: e.target.value })}
                title="Couleur"
              />
              <NameInput col={c} onSave={(name) => update(c.id, { name })} />
              <span className="w-16 shrink-0 text-right text-xs text-zinc-400 tabular-nums">{count} tâche{count > 1 ? 's' : ''}</span>
              {c.system_status ? (
                <span className="flex shrink-0 sm:w-[196px] items-center gap-1.5 text-xs text-zinc-400">
                  <Lock size={12} /> <span className="max-sm:sr-only">Colonne de base</span>
                </span>
              ) : (
                <>
                  <select className="input h-8 min-w-0 flex-1 py-1 sm:w-40 sm:flex-none text-xs" value={c.base_status} onChange={(e) => update(c.id, { base_status: e.target.value as Status })} title="Comportement">
                    {BASES.map((b) => (
                      <option key={b.id} value={b.id}>
                        Comme « {b.label} »
                      </option>
                    ))}
                  </select>
                  <button className="btn-ghost p-1.5 hover:text-red-600" onClick={() => remove(c)} disabled={busy} title="Supprimer la colonne">
                    <Trash2 size={14} />
                  </button>
                </>
              )}
            </div>
          )
        })}
      </div>
      <form className="mt-4 flex flex-wrap items-center gap-2" onSubmit={add}>
        <input type="color" className="h-9 w-10 cursor-pointer rounded-lg border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
        <input className="input min-w-0 flex-1 sm:w-56 sm:flex-none" placeholder="Nouvelle colonne (ex. Relecture)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={40} />
        <select className="input w-full sm:w-44" value={form.base} onChange={(e) => setForm({ ...form, base: e.target.value as Status })}>
          {BASES.map((b) => (
            <option key={b.id} value={b.id}>
              Comme « {b.label} »
            </option>
          ))}
        </select>
        <button className="btn-outline" disabled={!form.name.trim() || busy}>
          Ajouter la colonne
        </button>
      </form>
    </section>
  )
}
