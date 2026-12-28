import { useEffect, useState, type ReactNode } from 'react'
import { CheckCircle2, Mic, Share } from 'lucide-react'
import { InstallLinkButton } from '../components/InstallLink'
import { useAuth } from '../lib/auth'
import { isAndroid, isIPhone } from '../lib/device'
import { supabase } from '../lib/supabase'

interface InstallPrompt extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}
const w = window as unknown as { installPrompt?: InstallPrompt }

function AndroidInstall() {
  const [prompt, setPrompt] = useState(w.installPrompt)
  const [installed, setInstalled] = useState(false)
  useEffect(() => {
    const ready = () => setPrompt(w.installPrompt)
    const done = () => setInstalled(true)
    window.addEventListener('installprompt-ready', ready)
    window.addEventListener('appinstalled', done)
    return () => {
      window.removeEventListener('installprompt-ready', ready)
      window.removeEventListener('appinstalled', done)
    }
  }, [])

  if (installed)
    return (
      <p className="flex items-start gap-2 text-sm">
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" /> C’est ajouté. Appuie sur « Nouvelle tâche » sur ton écran d’accueil et autorise le micro la première fois.
      </p>
    )
  if (prompt)
    return (
      <button
        className="btn-primary w-full py-3"
        onClick={async () => {
          const { outcome } = await prompt.prompt()
          w.installPrompt = undefined
          setPrompt(undefined)
          if (outcome === 'accepted') setInstalled(true)
        }}
      >
        <Mic size={16} /> Ajouter le raccourci
      </button>
    )
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm text-zinc-600 dark:text-zinc-300">
      <li>Dans Chrome, ouvre le menu ⋮.</li>
      <li>Choisis « Ajouter à l’écran d’accueil » et confirme.</li>
    </ol>
  )
}

function IPhoneInstall() {
  return (
    <ol className="list-decimal space-y-3 pl-5 text-sm text-zinc-600 dark:text-zinc-300">
      <li>
        Dans Safari, appuie sur « Partager » <Share size={15} className="inline align-text-bottom" />. Si tu ne le vois pas, ouvre d’abord le menu « ··· ».
      </li>
      <li>
        Choisis « Sur l’écran d’accueil », <b>désactive l’option d’ouverture en app web</b> si elle est proposée, puis appuie sur « Ajouter ».
      </li>
    </ol>
  )
}

/** Page ouverte depuis l'email : connecte la personne, puis montre comment ajouter le raccourci à l'écran d'accueil. */
export function InstallPage() {
  const { session, profile, loading } = useAuth()
  const [token, setToken] = useState(() => new URLSearchParams(location.search).get('token_hash'))
  const [busy, setBusy] = useState(false)
  const [invalid, setInvalid] = useState(false)

  // Le raccourci garde l'adresse affichée : il doit ouvrir la dictée, pas cette page.
  const ready = !token && !invalid && !!session && (isIPhone || isAndroid)
  useEffect(() => {
    if (ready) history.replaceState(null, '', '/dictee')
  }, [ready])

  // Connexion au clic seulement : les antivirus de messagerie ouvrent les liens et useraient celui-ci.
  async function signIn() {
    setBusy(true)
    const { error } = await supabase.auth.verifyOtp({ token_hash: token!, type: 'magiclink' })
    history.replaceState(null, '', '/installer')
    setToken(null)
    setInvalid(!!error)
    setBusy(false)
  }

  let content: ReactNode
  if (token)
    content = (
      <div className="space-y-3">
        {(isIPhone || isAndroid) && <p className="text-sm text-zinc-500">Vérifie d’abord que cette page est ouverte dans {isIPhone ? 'Safari' : 'Chrome'}, pas dans ton app de mail. Sinon, choisis « Ouvrir dans {isIPhone ? 'Safari' : 'Chrome'} ».</p>}
        <button className="btn-primary w-full py-3" disabled={busy} onClick={signIn}>
          {busy ? 'Connexion…' : 'Me connecter'}
        </button>
      </div>
    )
  else if (loading) content = <p className="text-sm text-zinc-500">Chargement…</p>
  else if (!session || invalid)
    content = (
      <div className="space-y-4">
        <p className="text-sm text-zinc-500">{invalid ? 'Ce lien n’est plus valable : il a déjà servi ou a expiré (1 heure).' : 'Tu n’es pas connecté.'} Demande un nouveau lien depuis la page de connexion.</p>
        <a className="btn-outline" href="/">
          Aller à la connexion
        </a>
      </div>
    )
  else if (ready)
    content = (
      <div className="space-y-6">
        {isIPhone ? <IPhoneInstall /> : <AndroidInstall />}
        <a className="btn-ghost w-full" href="/dictee">
          Essayer la dictée maintenant
        </a>
      </div>
    )
  else
    content = (
      <div className="space-y-3">
        <p className="text-sm text-zinc-500">Ouvre cette page sur ton téléphone pour ajouter le raccourci.</p>
        <InstallLinkButton email={profile?.email ?? ''} />
      </div>
    )

  return (
    <div className="flex min-h-screen justify-center p-6 sm:items-center">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2.5">
          <img src="/icon-micro-192.png" className="size-10" alt="" />
          <div>
            <p className="text-sm font-semibold">Tâches</p>
            <p className="text-xs text-zinc-500">Protéalpes</p>
          </div>
        </div>
        <h1 className="mb-1 text-xl font-semibold tracking-tight">Le raccourci « Nouvelle tâche »</h1>
        <p className="mb-6 text-sm text-zinc-500">Tu appuies, tu parles, la tâche est créée.</p>
        {content}
      </div>
    </div>
  )
}
