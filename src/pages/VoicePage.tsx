import { useState } from 'react'
import { Check, Loader2, Mic, Square, X } from 'lucide-react'
import { sendVoice, type CreatedTask } from '../components/VoiceTask'
import { UrgentBadge } from '../components/ui'
import { formatDate } from '../lib/constants'
import { speechSupported, useDictation } from '../lib/speech'

/** Page /dictee, ouverte par le raccourci « Nouvelle tâche » du téléphone : on parle, la tâche est analysée puis créée directement. */
export function VoicePage() {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [task, setTask] = useState<CreatedTask | null>(null)

  async function send(value: string) {
    if (!value.trim()) return setError('Je n’ai rien entendu. Réessaie, ou écris ta demande. Le micro de ton clavier marche aussi.')
    setBusy(true)
    setError(null)
    try {
      setTask(await sendVoice(value.trim(), true))
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  const dictation = useDictation(setText, (final) => {
    setText(final)
    void send(final)
  })

  function start(initial = text) {
    setError(null)
    setTask(null)
    setText(initial)
    dictation.start(initial)
  }

  function cancel() {
    dictation.cancel()
    setText('')
  }

  const message = dictation.error ?? error
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center p-6 text-center" role="status">
      <div className="w-full max-w-sm space-y-6">
        {task ? (
          <>
            <div className="mx-auto flex size-24 animate-[pop_.35s_ease-out] items-center justify-center rounded-full bg-emerald-500 text-white">
              <Check size={52} strokeWidth={3} />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-semibold tracking-tight">Tâche ajoutée</h1>
              <p className="text-base">{task.title}</p>
              <p className="flex flex-wrap items-center justify-center gap-2 text-sm text-zinc-500">
                {task.urgent && <UrgentBadge />}
                {task.assignee && <span>Pour {task.assignee}</span>}
                {task.due_date && <span>· {formatDate(task.due_date)}</span>}
              </p>
              {task.unknown_person && <p className="text-sm text-amber-700 dark:text-amber-400">Je n’ai pas pu identifier « {task.unknown_person} » dans l’équipe.</p>}
              {!task.analysed && <p className="text-sm text-amber-700 dark:text-amber-400">L’analyse n’a pas marché : ta demande est enregistrée telle quelle, à compléter.</p>}
            </div>
            <div className="space-y-2">
              <button className="btn-primary w-full py-3" onClick={() => start('')}>
                <Mic size={16} /> Dicter une autre tâche
              </button>
              <a className="btn-ghost w-full" href={`/?tache=${task.id}`}>
                Voir ou modifier la tâche
              </a>
            </div>
          </>
        ) : busy ? (
          <>
            <Loader2 size={72} strokeWidth={1.5} className="mx-auto animate-spin text-accent" />
            <div className="space-y-2">
              <h1 className="text-xl font-semibold tracking-tight">Analyse en cours…</h1>
              <p className="text-sm text-zinc-500">J’analyse ce que tu as dit et je le transforme en tâche.</p>
            </div>
            <p className="text-sm text-zinc-400 italic">« {text} »</p>
          </>
        ) : dictation.listening ? (
          <>
            <button aria-label="Terminer" className="mx-auto flex size-28 animate-pulse items-center justify-center rounded-full bg-red-500 text-white" onClick={dictation.stop}>
              <Square size={36} fill="currentColor" />
            </button>
            <div className="space-y-2">
              <h1 className="text-xl font-semibold tracking-tight">Je t’écoute…</h1>
              <p className="text-sm text-zinc-500">Appuie sur le bouton quand tu as fini.</p>
            </div>
            <p className="min-h-12 text-base">{text}</p>
            <button className="btn-outline w-full py-3" onClick={cancel}>
              <X size={16} /> Annuler
            </button>
          </>
        ) : (
          <>
            {speechSupported && (
              <button aria-label="Dicter" className="mx-auto flex size-28 items-center justify-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" onClick={() => start()}>
                <Mic size={44} />
              </button>
            )}
            <h1 className="text-xl font-semibold tracking-tight">{speechSupported ? 'Appuie et dicte ta tâche' : 'Écris ta tâche'}</h1>
            {!text && !message && (
              <div className="space-y-1.5 text-zinc-500">
                <p className="text-xs">Par exemple :</p>
                <p className="text-base italic">« Demande à Teddy de corriger le menu du site sur mobile pour vendredi, c’est urgent »</p>
              </div>
            )}
            {message && <p className="text-sm text-red-600 dark:text-red-400">{message}</p>}
            {(!speechSupported || text || message) && (
              <div className="space-y-2">
                <textarea aria-label="Ta demande" className="input min-h-24 text-base" maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
                <button className="btn-primary w-full py-3" disabled={!text.trim()} onClick={() => send(text)}>
                  Créer la tâche
                </button>
              </div>
            )}
          </>
        )}
        {!task && !busy && (
          <a className="block text-xs text-zinc-400" href="/">
            Ouvrir l’outil
          </a>
        )}
      </div>
    </div>
  )
}
