import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Loader2, Mic, Sparkles, Square, X } from 'lucide-react'
import { speechSupported, useDictation } from '../lib/speech'
import { supabase } from '../lib/supabase'

export interface TaskDraft {
  title: string
  description: string
  urgent: boolean
  assignee_id: string | null
  unknown_person: string | null
  category_id: string | null
  due_date: string | null
}

export interface CreatedTask {
  id: string
  title: string
  assignee: string | null
  urgent: boolean
  due_date: string | null
  unknown_person: string | null
  analysed: boolean
}

/** Sans `create` : brouillon à relire. Avec : la tâche est créée directement. */
export async function sendVoice(text: string): Promise<TaskDraft>
export async function sendVoice(text: string, create: true): Promise<CreatedTask>
export async function sendVoice(text: string, create = false) {
  const { data, error } = await supabase.functions.invoke('voice-task', { body: { text, create } })
  if (!error) return data
  const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
  throw new Error(body?.error ?? 'L’analyse de la demande a échoué, réessaie.')
}

/** Dicter (ou écrire) une demande en langage courant pour pré-remplir la tâche. */
export function VoiceTask({ onDraft }: { onDraft: (d: TaskDraft) => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<TaskDraft | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function run(value: string) {
    if (!value.trim()) return setError('Je n’ai rien entendu. Réessaie en parlant près du micro.')
    setBusy(true)
    setError(null)
    try {
      const draft = await sendVoice(value.trim())
      if (!mounted.current) return
      onDraft(draft)
      setDone(draft)
    } catch (e) {
      if (mounted.current) setError((e as Error).message)
    }
    if (mounted.current) setBusy(false)
  }

  const dictation = useDictation(setText, (final) => {
    setText(final)
    void run(final)
  })

  function start() {
    setOpen(true)
    setError(null)
    setDone(null)
    if (speechSupported) dictation.start(text)
  }

  function cancel() {
    dictation.cancel()
    setText('')
    setOpen(false)
  }

  if (!open)
    return (
      <button
        type="button"
        onClick={start}
        className="flex w-full items-center gap-3 rounded-lg border border-accent/30 bg-accent/5 px-3 py-3 text-left transition hover:border-accent/60 hover:bg-accent/10"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-white">
          <Mic size={18} />
        </span>
        <span>
          <span className="block text-sm font-semibold">Dicter la tâche</span>
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">Tu parles, les champs se remplissent. Ex. : « Demande à Teddy de corriger le menu du site pour vendredi, c’est urgent »</span>
        </span>
      </button>
    )

  const message = dictation.error ?? error
  return (
    <div className="space-y-2.5 rounded-lg border border-zinc-200 bg-zinc-50/60 p-3 dark:border-zinc-800 dark:bg-zinc-950/40">
      <div className="flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400" role="status">
        {dictation.listening ? (
          <>
            <span className="size-2 animate-pulse rounded-full bg-red-500" /> Je t’écoute…
          </>
        ) : busy ? (
          <>
            <Loader2 size={13} className="animate-spin" /> J’analyse ce que tu as dit et je le transforme en tâche…
          </>
        ) : done ? (
          <>
            <CheckCircle2 size={13} className="text-emerald-600" /> Tâche pré-remplie : relis, corrige si besoin, puis crée-la.
          </>
        ) : speechSupported ? (
          'Ta demande'
        ) : (
          'Ce navigateur ne gère pas la dictée : écris ta demande, ou utilise le micro de ton clavier.'
        )}
      </div>
      <textarea
        aria-label="Ta demande"
        className="input min-h-20 resize-y"
        rows={3}
        maxLength={4000}
        readOnly={dictation.listening || busy}
        autoFocus={!speechSupported}
        placeholder="Ex. : Demande à Teddy de corriger le menu du site sur mobile pour vendredi, c’est urgent."
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setDone(null)
        }}
      />
      {done?.unknown_person && <p className="text-xs text-amber-700 dark:text-amber-400">Je n’ai pas pu identifier « {done.unknown_person} » avec certitude dans l’équipe : choisis la personne assignée ci-dessous.</p>}
      {message && <p className="text-xs text-red-600 dark:text-red-400">{message}</p>}
      <div className="flex flex-wrap gap-2">
        {dictation.listening ? (
          <>
            <button type="button" className="btn-primary" onClick={dictation.stop}>
              <Square size={13} fill="currentColor" /> Terminer
            </button>
            <button type="button" className="btn-outline" onClick={cancel}>
              <X size={14} /> Annuler
            </button>
          </>
        ) : (
          <>
            {!done && (
              <button type="button" className="btn-primary" disabled={busy || !text.trim()} onClick={() => run(text)}>
                <Sparkles size={14} /> Remplir la tâche
              </button>
            )}
            {speechSupported && (
              <button type="button" className="btn-outline" disabled={busy} onClick={start}>
                <Mic size={14} /> {text.trim() ? 'Continuer à dicter' : 'Dicter'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
