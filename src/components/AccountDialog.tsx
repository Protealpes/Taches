import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Modal } from './ui'

export function AccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, refreshProfile } = useAuth()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    if (open && profile) {
      setName(profile.full_name)
      setPassword('')
      setMsg(null)
    }
  }, [open, profile])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!profile) return
    setMsg(null)
    if (name.trim() && name.trim() !== profile.full_name) {
      const { error } = await supabase.from('profiles').update({ full_name: name.trim() }).eq('id', profile.id)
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
