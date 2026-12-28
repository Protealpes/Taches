import { useCallback, useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { SHORTCUT_URL, formatDateTime } from '../lib/constants'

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

/** Clé personnelle utilisée par le Raccourci iPhone : création, remplacement, désactivation. */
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
    <div className="space-y-3">
      {key && (
        <div className="space-y-2.5 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-950/40">
          <CopyField label="Ta clé" value={key} />
          {!SHORTCUT_URL && <CopyField label="Adresse" value={ENDPOINT} />}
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
