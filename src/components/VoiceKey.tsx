import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Mic } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDateTime } from '../lib/constants'

const ENDPOINT = `${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/voice-task`

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex gap-2">
        <input readOnly aria-label={label} className="input font-mono text-xs" value={value} onFocus={(e) => e.target.select()} />
        <button
          type="button"
          className="btn-outline shrink-0"
          onClick={async () => {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copié' : 'Copier'}
        </button>
      </div>
    </div>
  )
}

/** Créer des tâches à la voix depuis le téléphone : clé personnelle et étapes d'installation. */
export function VoiceKey() {
  const [status, setStatus] = useState<{ created_at: string; last_used_at: string | null } | null>(null)
  const [key, setKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('voice_key_status')
    setStatus(data?.[0] ?? null)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  async function run(fn: 'create_voice_key' | 'disable_voice_key') {
    setBusy(true)
    setError(null)
    const { data, error } = await supabase.rpc(fn)
    if (error) setError(error.message)
    else setKey(fn === 'create_voice_key' ? (data as string) : null)
    await load()
    setBusy(false)
  }

  return (
    <div className="space-y-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
      <div>
        <p className="mb-1 flex items-center gap-1.5 text-sm font-medium">
          <Mic size={14} /> Tâche vocale depuis le téléphone
        </p>
        <p className="text-xs text-zinc-500">Un bouton sur ton téléphone, tu parles, la tâche est créée à ton nom.</p>
      </div>

      <details className="text-xs text-zinc-600 dark:text-zinc-300">
        <summary className="cursor-pointer font-medium">Sur iPhone</summary>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5">
          <li>Crée ta clé ci-dessous.</li>
          <li>Dans l’app Raccourcis, crée un raccourci « Nouvelle tâche » et ajoute l’action « Dicter du texte » (langue : français).</li>
          <li>Ajoute « Obtenir le contenu de l’URL » et colle l’adresse. Déplie l’action, choisis la méthode POST et un corps JSON.</li>
          <li>
            Ajoute deux champs de type Texte : <b>cle</b> avec ta clé, et <b>texte</b> avec la variable « Texte dicté ».
          </li>
          <li>Ajoute « Afficher la notification » avec la variable « Contenu de l’URL ».</li>
          <li>Partage le raccourci sur l’écran d’accueil, ou choisis-le dans Réglages, Bouton Action.</li>
        </ol>
      </details>
      <details className="text-xs text-zinc-600 dark:text-zinc-300">
        <summary className="cursor-pointer font-medium">Sur Android (sans clé)</summary>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5">
          <li>Ouvre l’outil dans Chrome, menu ⋮, puis « Ajouter à l’écran d’accueil » et « Installer ».</li>
          <li>Appuie longuement sur l’icône Tâches, puis fais glisser « Tâche vocale » sur l’écran d’accueil.</li>
          <li>Au premier lancement, autorise le micro.</li>
        </ol>
      </details>

      {key && (
        <div className="space-y-2.5 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-950/40">
          <CopyField label="Adresse" value={ENDPOINT} />
          <CopyField label="Ta clé" value={key} />
          <p className="text-xs text-amber-700 dark:text-amber-400">Copie la clé maintenant : elle ne sera plus affichée. Garde-la pour toi.</p>
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-outline" disabled={busy} onClick={() => run('create_voice_key')}>
          {status ? 'Remplacer ma clé' : 'Créer ma clé'}
        </button>
        {status && (
          <button type="button" className="btn-ghost" disabled={busy} onClick={() => run('disable_voice_key')}>
            Désactiver
          </button>
        )}
        {status && <span className="text-xs text-zinc-500">{status.last_used_at ? `Utilisée le ${formatDateTime(status.last_used_at)}` : 'Clé active, pas encore utilisée'}</span>}
      </div>
    </div>
  )
}
