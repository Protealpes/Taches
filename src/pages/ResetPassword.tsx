import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

/** Page ouverte depuis l'email « Choisis ton mot de passe » (lien valable 1 heure, à usage unique). */
export function ResetPassword() {
  const [state, setState] = useState<'checking' | 'ready' | 'invalid' | 'saving'>('checking')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const token_hash = new URLSearchParams(location.search).get('token_hash')
    if (!token_hash) {
      setState('invalid')
      return
    }
    supabase.auth.verifyOtp({ token_hash, type: 'recovery' }).then(({ error }) => {
      // le lien ne sert qu'une fois : on le retire de l'adresse
      history.replaceState(null, '', '/nouveau-mot-de-passe')
      setState(error ? 'invalid' : 'ready')
    })
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 8) return setError('8 caractères minimum.')
    if (password !== confirm) return setError('Les deux mots de passe ne sont pas identiques.')
    setState('saving')
    setError(null)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      setState('ready')
      setError(error.message.includes('different') ? 'Choisis un mot de passe différent de l’ancien.' : error.message)
      return
    }
    location.replace('/')
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2.5">
          <img src="/favicon.svg" className="size-8" alt="" />
          <div>
            <p className="text-sm font-semibold">Tâches</p>
            <p className="text-xs text-zinc-500">Protéalpes</p>
          </div>
        </div>
        <h1 className="mb-1 text-xl font-semibold tracking-tight">Choisis ton mot de passe</h1>
        {state === 'checking' && <p className="text-sm text-zinc-500">Vérification du lien…</p>}
        {state === 'invalid' && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-500">Ce lien n’est plus valable : il a déjà servi ou a expiré (1 heure). Demande un nouveau lien à un administrateur.</p>
            <a className="btn-outline" href="/">
              Aller à la connexion
            </a>
          </div>
        )}
        {(state === 'ready' || state === 'saving') && (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <div>
              <label className="label" htmlFor="pwd">Nouveau mot de passe</label>
              <input id="pwd" type="password" autoComplete="new-password" className="input" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
            </div>
            <div>
              <label className="label" htmlFor="pwd2">Confirme le mot de passe</label>
              <input id="pwd2" type="password" autoComplete="new-password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button className="btn-primary w-full py-2.5" disabled={state === 'saving'}>
              {state === 'saving' ? 'Enregistrement…' : 'Enregistrer et me connecter'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
