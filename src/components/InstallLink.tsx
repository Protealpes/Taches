import { useState } from 'react'
import { Smartphone } from 'lucide-react'
import { supabase } from '../lib/supabase'

/** Envoie par email le lien qui connecte et guide l'ajout du raccourci vocal sur le téléphone. */
export function InstallLinkButton({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  async function send() {
    setError(null)
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError('Saisis d’abord ton adresse email.')
    setState('sending')
    const { error } = await supabase.functions.invoke('install-link', { body: { email: email.trim() } })
    setState(error ? 'idle' : 'sent')
    if (error) setError('L’envoi n’a pas marché, réessaie.')
  }

  return (
    <div className="space-y-2">
      <button type="button" className="btn-outline" disabled={state !== 'idle'} onClick={send}>
        <Smartphone size={14} /> {state === 'sending' ? 'Envoi…' : state === 'sent' ? 'Lien demandé' : 'Recevoir le lien par email'}
      </button>
      {state === 'sent' && <p className="text-xs text-zinc-500">Si un compte existe avec cette adresse, l’email arrive dans quelques instants. Ouvre-le sur ton téléphone.</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  )
}
