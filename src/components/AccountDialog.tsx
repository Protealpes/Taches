import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { Profile } from '../lib/types'
import { Modal, Toggle } from './ui'
import { InstallLinkButton } from './InstallLink'
import { VoiceKey } from './VoiceKey'

type Prefs = Pick<Profile, 'notify_assigned' | 'notify_waiting' | 'notify_reply' | 'notify_comment' | 'notify_overdue' | 'notify_my_tasks' | 'notify_my_tasks_done'>

const SITUATIONS: { key: keyof Prefs; label: string }[] = [
  { key: 'notify_my_tasks', label: 'Une tâche que j’ai créée change de statut (en cours, en attente, besoin d’infos, terminée)' },
  { key: 'notify_my_tasks_done', label: 'Une tâche que j’ai créée est terminée' },
  { key: 'notify_assigned', label: 'Une tâche m’est assignée' },
  { key: 'notify_waiting', label: 'Quelqu’un attend ma réponse' },
  { key: 'notify_reply', label: 'On répond à ma demande' },
  { key: 'notify_comment', label: 'Un commentaire est ajouté' },
  { key: 'notify_overdue', label: 'L’échéance est dépassée' },
]

const pickPrefs = (p: Profile) => Object.fromEntries(SITUATIONS.map(({ key }) => [key, p[key]])) as Prefs

export function AccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, refreshProfile } = useAuth()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [backup, setBackup] = useState('')
  const [savedBackup, setSavedBackup] = useState('')

  useEffect(() => {
    if (open && profile) {
      setName(profile.full_name)
      setPassword('')
      setPrefs(pickPrefs(profile))
      setMsg(null)
      setBackup('')
      setSavedBackup('')
      supabase
        .from('notification_emails')
        .select('urgent_email')
        .eq('user_id', profile.id)
        .maybeSingle()
        .then(({ data }) => {
          setBackup(data?.urgent_email ?? '')
          setSavedBackup(data?.urgent_email ?? '')
        })
    }
  }, [open, profile])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!profile) return
    setMsg(null)
    const patch: Partial<Profile> = {}
    if (name.trim() && name.trim() !== profile.full_name) patch.full_name = name.trim()
    if (prefs) for (const { key } of SITUATIONS) if (prefs[key] !== profile[key]) patch[key] = prefs[key]
    if (Object.keys(patch).length) {
      const { error } = await supabase.from('profiles').update(patch).eq('id', profile.id)
      if (error) return setMsg(error.message)
    }
    const nextBackup = backup.trim()
    if (nextBackup !== savedBackup) {
      if (nextBackup && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nextBackup)) return setMsg('L’adresse de secours n’est pas valide.')
      const { error } = nextBackup
        ? await supabase.from('notification_emails').upsert({ user_id: profile.id, urgent_email: nextBackup, updated_at: new Date().toISOString() })
        : await supabase.from('notification_emails').delete().eq('user_id', profile.id)
      if (error) return setMsg(error.message)
    }
    if (password) {
      if (password.length < 8) return setMsg('Le mot de passe doit faire au moins 8 caractères.')
      const { error } = await supabase.auth.updateUser({ password })
      if (error) return setMsg(error.message)
    }
    await refreshProfile()
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Mon compte">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <span className="label">Nom affiché</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <span className="label">Nouveau mot de passe</span>
          <input type="password" autoComplete="new-password" className="input" placeholder="Laisser vide pour ne pas changer" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <p className="mb-1 text-sm font-medium">Notifications par email</p>
          <p className="mb-3 text-xs text-zinc-500">Choisis les situations pour lesquelles tu veux un email, sur les tâches qui te concernent.</p>
          <div className="space-y-2.5">
            <Toggle checked disabled onChange={() => {}} label={<span>Tâches urgentes <span className="text-xs text-zinc-500">(toujours envoyé)</span></span>} />
            <div className="pb-1 pl-[46px]">
              <span className="label">Adresse de secours pour les urgences</span>
              <input
                type="email"
                className="input"
                placeholder="Facultatif, par ex. ton adresse perso"
                value={backup}
                onChange={(e) => setBackup(e.target.value)}
              />
              <p className="mt-1 text-xs text-zinc-500">Les emails des tâches urgentes y sont aussi envoyés. Elle n’est visible que par toi.</p>
            </div>
            {prefs &&
              SITUATIONS.map(({ key, label }) => (
                <Toggle key={key} tone="accent" checked={prefs[key]} onChange={(v) => setPrefs({ ...prefs, [key]: v })} label={label} />
              ))}
          </div>
        </div>
        <div className="space-y-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <div>
            <p className="mb-1 text-sm font-medium">Tâche vocale depuis le téléphone</p>
            <p className="text-xs text-zinc-500">Un bouton sur ton écran d’accueil : tu appuies, tu parles, la tâche est créée à ton nom.</p>
          </div>
          <InstallLinkButton email={profile?.email ?? ''} />
          <details className="text-xs text-zinc-500">
            <summary className="cursor-pointer">Clé du raccourci iPhone</summary>
            <div className="pt-3">
              <VoiceKey />
            </div>
          </details>
        </div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Annuler
          </button>
          <button className="btn-primary">Enregistrer</button>
        </div>
      </form>
    </Modal>
  )
}
