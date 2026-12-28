import { useState } from 'react'
import { InstallLinkButton } from '../components/InstallLink'
import { supabase } from '../lib/supabase'

export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setLoading(false)
    if (error) setError(error.message === 'Invalid login credentials' ? 'Email ou mot de passe incorrect.' : error.message)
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
        <h1 className="mb-1 text-xl font-semibold tracking-tight">Connexion</h1>
        <p className="mb-6 text-sm text-zinc-500">Utilise le compte créé par ton administrateur.</p>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="password">Mot de passe</label>
            <input id="password" type="password" autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full py-2.5" disabled={loading}>
            {loading ? 'Connexion…' : 'Se connecter'}
          </button>
        </form>
        <div className="mt-8 border-t border-zinc-200 pt-5 dark:border-zinc-800">
          <p className="mb-1 text-sm font-medium">Créer des tâches à la voix</p>
          <p className="mb-3 text-xs text-zinc-500">Saisis ton email ci-dessus : tu recevras un lien pour installer le bouton sur ton téléphone.</p>
          <InstallLinkButton email={email} />
        </div>
      </div>
    </div>
  )
}
