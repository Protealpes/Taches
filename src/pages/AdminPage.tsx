import { useState } from 'react'
import { KeyRound, Mail, Pencil, Plus, Trash2 } from 'lucide-react'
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
  const [editName, setEditName] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [pwdMode, setPwdMode] = useState(false)
  const [sendPwd, setSendPwd] = useState(true)

  if (me?.role !== 'admin') return <p className="p-6 text-sm text-zinc-500">Accès réservé aux administrateurs.</p>

  function openUser(p: Profile) {
    setPwdFor(p)
    setEditName(p.full_name)
    setNotice(null)
    setPwdMode(false)
    setSendPwd(true)
    setForm((f) => ({ ...f, password: randomPassword() }))
    setError(null)
  }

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
      <div className="mx-auto max-w-4xl space-y-10 px-4 py-6 md:px-6 md:py-8">
        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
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
            <table className="w-full text-sm max-sm:block">
              <thead className="max-sm:hidden border-b border-zinc-100 text-left text-xs text-zinc-500 dark:border-zinc-800">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Nom</th>
                  <th className="px-4 py-2.5 font-medium">Rôle</th>
                  <th className="px-4 py-2.5 font-medium">Statut</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="max-sm:block divide-y divide-zinc-100 dark:divide-zinc-800">
                {profiles.map((p) => (
                  <tr key={p.id} className={`max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-2 max-sm:p-3 ${p.active ? '' : 'bg-zinc-50/60 dark:bg-zinc-900/40'}`}>
                    <td className="px-4 py-3 max-sm:w-full max-sm:p-0">
                      <div role="button" tabIndex={0} className={`flex cursor-pointer items-center gap-3 rounded-lg hover:opacity-80 ${p.active ? '' : 'opacity-50'}`} onClick={() => openUser(p)} onKeyDown={(e) => e.key === 'Enter' && openUser(p)} title="Modifier l’utilisateur">
                        <Avatar profile={p} size={30} />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{p.full_name}</p>
                          <p className="truncate text-xs text-zinc-500">{p.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 max-sm:p-0">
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
                    <td className="px-4 py-3 max-sm:p-0">
                      <StatusSelect profile={p} disabled={p.id === me.id || busy} onChange={(active) => run(async () => void (await adminCall({ action: 'set_active', user_id: p.id, active })))} />
                    </td>
                    <td className="px-4 py-3 text-right max-sm:ml-auto max-sm:p-0">
                      <button className="btn-ghost px-2 py-1.5 text-xs" onClick={() => openUser(p)}>
                        <Pencil size={14} /> <span className="max-lg:sr-only">Modifier</span>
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
            className="mt-4 flex flex-wrap items-center gap-2"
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
            <input className="input min-w-0 flex-1 sm:w-56 sm:flex-none" placeholder="Nouvelle catégorie" value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} maxLength={40} />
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
          <div className="grid gap-3 sm:grid-cols-2">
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

      <Modal open={!!pwdFor} onClose={() => setPwdFor(null)} title="Modifier l’utilisateur">
        {pwdFor && (() => {
          const p = profiles.find((x) => x.id === pwdFor.id) ?? pwdFor
          const self = p.id === me.id
          return (
            <div className="space-y-5">
              <form
                className="space-y-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!editName.trim() || editName.trim() === p.full_name) return
                  run(async () => {
                    await adminCall({ action: 'rename', user_id: p.id, full_name: editName.trim() })
                    setNotice('Nom enregistré.')
                  })
                }}
              >
                <span className="label">Nom affiché</span>
                <div className="flex gap-2">
                  <input className="input" value={editName} maxLength={80} onChange={(e) => setEditName(e.target.value)} />
                  <button className="btn-outline shrink-0" disabled={busy || !editName.trim() || editName.trim() === p.full_name}>
                    Enregistrer
                  </button>
                </div>
                <p className="pt-1 text-xs text-zinc-500">{p.email}</p>
              </form>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="label">Rôle</span>
                  <select className="input" value={p.role} disabled={self || busy} onChange={(e) => run(async () => void (await supabase.from('profiles').update({ role: e.target.value }).eq('id', p.id).throwOnError()))}>
                    <option value="membre">Membre</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <span className="label">Statut</span>
                  <StatusSelect profile={p} wide disabled={self || busy} onChange={(active) => run(async () => void (await adminCall({ action: 'set_active', user_id: p.id, active })))} />
                </div>
              </div>

              <div className="space-y-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                <span className="label">Mot de passe</span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-outline"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await adminCall({ action: 'send_reset', user_id: p.id })
                        setNotice(`Lien de réinitialisation envoyé à ${p.email} (valable 1 heure).`)
                      })
                    }
                  >
                    <Mail size={14} /> Envoyer un lien de réinitialisation
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setPwdMode((v) => !v)}>
                    <KeyRound size={14} /> Définir un mot de passe provisoire
                  </button>
                </div>
                {pwdMode && (
                  <form
                    className="space-y-2 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-800/50"
                    onSubmit={(e) => {
                      e.preventDefault()
                      run(async () => {
                        const res = await adminCall({ action: 'set_password', user_id: p.id, password: form.password, send_email: sendPwd })
                        setPwdMode(false)
                        if (sendPwd && !res?.email_error) setNotice(`Nouveau mot de passe envoyé par email à ${p.email}.`)
                        else {
                          if (res?.email_error) setNotice(`Mot de passe changé, mais l’email n’est pas parti (${res.email_error}). Transmets-le toi-même.`)
                          setShown({ email: p.email, password: form.password })
                        }
                      })
                    }}
                  >
                    <input className="input font-mono" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                    <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300">
                      <input type="checkbox" checked={sendPwd} onChange={(e) => setSendPwd(e.target.checked)} /> L’envoyer par email à la personne
                    </label>
                    <button className="btn-primary" disabled={busy}>
                      Enregistrer le mot de passe
                    </button>
                  </form>
                )}
              </div>

              {notice && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">{notice}</p>}
              {error && <p className="text-sm text-red-600">{error}</p>}
              <div className="flex justify-end">
                <button className="btn-primary" onClick={() => setPwdFor(null)}>
                  Fermer
                </button>
              </div>
            </div>
          )
        })()}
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

function StatusSelect({ profile, disabled, onChange, wide }: { profile: Profile; disabled: boolean; onChange: (active: boolean) => void; wide?: boolean }) {
  return (
    <select
      className={`input py-1 font-medium ${wide ? '' : 'w-auto'} ${profile.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500'}`}
      value={profile.active ? 'actif' : 'inactif'}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value === 'actif')}
      title={disabled ? 'Tu ne peux pas modifier ton propre statut' : 'Activer ou désactiver le compte'}
    >
      <option value="actif">● Actif</option>
      <option value="inactif">○ Désactivé</option>
    </select>
  )
}
