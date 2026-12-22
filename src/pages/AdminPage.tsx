import { useState } from 'react'
import { KeyRound, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { useAuth } from '../lib/auth'
import type { Profile, Role } from '../lib/types'
import { Avatar, Modal } from '../components/ui'
import { ColumnsAdmin } from '../components/ColumnsAdmin'

async function adminCall(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) {
    let msg = error.message
    try {
      const ctx = (error as { context?: Response }).context
      if (ctx) msg = (await ctx.json()).error ?? msg
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  return data
}

function randomPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const arr = crypto.getRandomValues(new Uint32Array(14))
  return Array.from(arr, (n) => chars[n % chars.length]).join('')
}

export function AdminPage() {
  const { profile: me } = useAuth()
  const { profiles, categories, reloadPeople } = useData()
  const [creating, setCreating] = useState(false)
  const [pwdFor, setPwdFor] = useState<Profile | null>(null)
  const [form, setForm] = useState({ email: '', full_name: '', role: 'membre' as Role, password: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null)
  const [newCat, setNewCat] = useState({ name: '', color: '#64748b' })

  if (me?.role !== 'admin') return <p className="p-6 text-sm text-zinc-500">Accès réservé aux administrateurs.</p>

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
      await reloadPeople()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-10 px-6 py-8">
        <section>
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h1 className="text-lg font-semibold tracking-tight">Utilisateurs</h1>
              <p className="text-sm text-zinc-500">Ajoute les membres de l’équipe et choisis leur rôle.</p>
            </div>
            <button
              className="btn-primary"
              onClick={() => {
                setForm({ email: '', full_name: '', role: 'membre', password: randomPassword() })
                setError(null)
                setCreating(true)
              }}
            >
              <Plus size={15} /> Ajouter un utilisateur
            </button>
          </div>
          {error && !creating && !pwdFor && <p className="mb-3 text-sm text-red-600">{error}</p>}
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-100 text-left text-xs text-zinc-500 dark:border-zinc-800">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Nom</th>
                  <th className="px-4 py-2.5 font-medium">Rôle</th>
                  <th className="px-4 py-2.5 font-medium">Statut</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {profiles.map((p) => (
                  <tr key={p.id} className={p.active ? '' : 'opacity-50'}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar profile={p} size={30} />
                        <div>
                          <p className="font-medium">{p.full_name}</p>
                          <p className="text-xs text-zinc-500">{p.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="input w-auto py-1"
                        value={p.role}
                        disabled={p.id === me.id || busy}
                        onChange={(e) => run(async () => void (await supabase.from('profiles').update({ role: e.target.value }).eq('id', p.id).throwOnError()))}
                      >
                        <option value="membre">Membre</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        disabled={p.id === me.id || busy}
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${p.active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800'}`}
                        onClick={() => run(async () => void (await adminCall({ action: 'set_active', user_id: p.id, active: !p.active })))}
                        title={p.active ? 'Cliquer pour désactiver' : 'Cliquer pour réactiver'}
                      >
                        {p.active ? 'Actif' : 'Désactivé'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button className="btn-ghost p-1.5" title="Définir un nouveau mot de passe" onClick={() => { setPwdFor(p); setForm((f) => ({ ...f, password: randomPassword() })); setError(null) }}>
                        <KeyRound size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <ColumnsAdmin run={run} busy={busy} />

        <section>
          <h2 className="text-lg font-semibold tracking-tight">Catégories</h2>
          <p className="mb-4 text-sm text-zinc-500">Les catégories servent à classer les tâches (Dev, Design, Marketing…).</p>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white py-1.5 pr-1.5 pl-3 text-sm dark:border-zinc-800 dark:bg-zinc-900">
                <span className="size-2 rounded-full" style={{ background: c.color }} />
                {c.name}
                <button
                  className="btn-ghost p-1 hover:text-red-600"
                  title="Supprimer la catégorie"
                  onClick={() => confirm(`Supprimer « ${c.name} » ? Les tâches concernées n’auront plus de catégorie.`) && run(async () => void (await supabase.from('categories').delete().eq('id', c.id).throwOnError()))}
                >
                  <Trash2 size={13} />
                </button>
              </span>
            ))}
          </div>
          <form
            className="mt-4 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!newCat.name.trim()) return
              run(async () => {
                await supabase.from('categories').insert({ name: newCat.name.trim(), color: newCat.color, position: categories.length + 1 }).throwOnError()
                setNewCat({ name: '', color: '#64748b' })
              })
            }}
          >
            <input type="color" className="h-9 w-10 cursor-pointer rounded-lg border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900" value={newCat.color} onChange={(e) => setNewCat({ ...newCat, color: e.target.value })} />
            <input className="input w-56" placeholder="Nouvelle catégorie" value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} maxLength={40} />
            <button className="btn-outline" disabled={!newCat.name.trim() || busy}>
              Ajouter
            </button>
          </form>
        </section>
      </div>

      <Modal open={creating} onClose={() => setCreating(false)} title="Ajouter un utilisateur">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            run(async () => {
              await adminCall({ action: 'create', ...form, email: form.email.trim(), full_name: form.full_name.trim() })
              setShown({ email: form.email.trim(), password: form.password })
              setCreating(false)
            })
          }}
        >
          <div>
            <span className="label">Nom complet</span>
            <input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </div>
          <div>
            <span className="label">Email</span>
            <input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="label">Rôle</span>
              <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                <option value="membre">Membre</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <span className="label">Mot de passe provisoire</span>
              <input className="input font-mono" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
          </div>
          <p className="text-xs text-zinc-500">La personne pourra changer son mot de passe depuis « Mon compte ».</p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setCreating(false)}>
              Annuler
            </button>
            <button className="btn-primary" disabled={busy}>
              Créer le compte
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!pwdFor} onClose={() => setPwdFor(null)} title={`Nouveau mot de passe · ${pwdFor?.full_name ?? ''}`}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            const p = pwdFor!
            run(async () => {
              await adminCall({ action: 'set_password', user_id: p.id, password: form.password })
              setShown({ email: p.email, password: form.password })
              setPwdFor(null)
            })
          }}
        >
          <input className="input font-mono" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setPwdFor(null)}>
              Annuler
            </button>
            <button className="btn-primary" disabled={busy}>
              Enregistrer
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!shown} onClose={() => setShown(null)} title="Identifiants à transmettre">
        <p className="mb-3 text-sm text-zinc-500">Transmets ces identifiants à la personne. Le mot de passe ne sera plus affiché ensuite.</p>
        <div className="space-y-1 rounded-lg bg-zinc-50 p-3 font-mono text-sm dark:bg-zinc-800">
          <p>{shown?.email}</p>
          <p>{shown?.password}</p>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-outline" onClick={() => navigator.clipboard.writeText(`Adresse : ${location.origin}\nEmail : ${shown?.email}\nMot de passe : ${shown?.password}`)}>
            Copier
          </button>
          <button className="btn-primary" onClick={() => setShown(null)}>
            OK
          </button>
        </div>
      </Modal>
    </div>
  )
}
