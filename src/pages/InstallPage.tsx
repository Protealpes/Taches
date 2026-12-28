import { useEffect, useState, type ReactNode } from 'react'
import { CheckCircle2, Mic } from 'lucide-react'
import { InstallLinkButton } from '../components/InstallLink'
import { VoiceKey } from '../components/VoiceKey'
import { useAuth } from '../lib/auth'
import { SHORTCUT_URL } from '../lib/constants'
import { supabase } from '../lib/supabase'

interface InstallPrompt extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}
const w = window as unknown as { installPrompt?: InstallPrompt }

const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isAndroid = /Android/i.test(navigator.userAgent)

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
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" /> C’est installé. Appuie sur « Nouvelle tâche » sur ton écran d’accueil et autorise le micro la première fois.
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
        <Mic size={16} /> Installer le bouton
      </button>
    )
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm text-zinc-600 dark:text-zinc-300">
      <li>Vérifie que cette page est ouverte dans Chrome. Sinon, ouvre le menu et choisis « Ouvrir dans Chrome ».</li>
      <li>Dans le menu ⋮ de Chrome, choisis « Ajouter à l’écran d’accueil », puis « Installer ».</li>
      <li>Appuie sur « Nouvelle tâche » sur ton écran d’accueil et autorise le micro la première fois.</li>
    </ol>
  )
}

function IPhoneInstall() {
  return (
    <div className="space-y-6 text-sm text-zinc-600 dark:text-zinc-300">
      <div className="space-y-3">
        <p className="font-medium text-zinc-900 dark:text-zinc-100">1. Crée ta clé et copie-la</p>
        <VoiceKey />
      </div>
      {SHORTCUT_URL ? (
        <div className="space-y-3">
          <p className="font-medium text-zinc-900 dark:text-zinc-100">2. Ajoute le raccourci et colle ta clé</p>
          <a className="btn-primary w-full py-3" href={SHORTCUT_URL}>
            <Mic size={16} /> Ajouter le raccourci
          </a>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="font-medium text-zinc-900 dark:text-zinc-100">2. Crée le raccourci dans l’app Raccourcis</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>Crée un raccourci nommé « Nouvelle tâche » et ajoute l’action « Dicter du texte », en français.</li>
            <li>Ajoute « Afficher la notification » avec le texte « J’analyse ta demande et je la transforme en tâche… ».</li>
            <li>Ajoute « Obtenir le contenu de l’URL » et colle l’adresse. Déplie l’action, choisis la méthode POST et un corps JSON.</li>
            <li>
              Ajoute deux champs de type Texte : <b>cle</b> avec ta clé, et <b>texte</b> avec la variable « Texte dicté ».
            </li>
            <li>Ajoute une deuxième « Afficher la notification » avec la variable « Contenu de l’URL » : elle confirme la tâche avec une coche verte.</li>
          </ol>
        </div>
      )}
      <div className="space-y-2">
        <p className="font-medium text-zinc-900 dark:text-zinc-100">3. Mets-le sur ton écran d’accueil</p>
        <p>Dans l’app Raccourcis, appuie longuement sur « Nouvelle tâche », puis « Partager » et « Sur l’écran d’accueil ». Tu peux aussi dire « Dis Siri, nouvelle tâche » ou le choisir dans Réglages, Bouton Action.</p>
      </div>
    </div>
  )
}

/** Page ouverte depuis l'email : connecte la personne, puis propose d'installer le bouton vocal. */
export function InstallPage() {
  const { session, profile, loading } = useAuth()
  const [token, setToken] = useState(() => new URLSearchParams(location.search).get('token_hash'))
  const [busy, setBusy] = useState(false)
  const [invalid, setInvalid] = useState(false)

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
      <button className="btn-primary w-full py-3" disabled={busy} onClick={signIn}>
        {busy ? 'Connexion…' : 'Me connecter et installer'}
      </button>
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
  else if (isAndroid) content = <AndroidInstall />
  else if (isIPhone) content = <IPhoneInstall />
  else
    content = (
      <div className="space-y-3">
        <p className="text-sm text-zinc-500">Ouvre cette page sur ton téléphone pour installer le bouton.</p>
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
        <h1 className="mb-1 text-xl font-semibold tracking-tight">Le bouton « Nouvelle tâche »</h1>
        <p className="mb-6 text-sm text-zinc-500">Tu appuies, tu parles, la tâche est créée.</p>
        {content}
      </div>
    </div>
  )
}
