import { useCallback, useEffect, useRef, useState } from 'react'
import { isAndroid, isIPhone } from './device'

// L'API de dictée du navigateur n'est pas décrite dans les types TypeScript standards.
interface RecognitionEvent {
  resultIndex: number
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>
}
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
const Recognizer = w.SpeechRecognition ?? w.webkitSpeechRecognition

export const speechSupported = !!Recognizer

const ERRORS: Record<string, string> = {
  'not-allowed': 'Le micro est bloqué. Autorise-le dans les réglages du navigateur pour ce site.',
  'service-not-allowed': 'La dictée est désactivée sur cet appareil. Écris ta demande ci-dessous.',
  'audio-capture': 'Aucun micro détecté.',
  network: 'La dictée ne répond pas dans ce navigateur. Écris ta demande ci-dessous ou essaie avec Chrome.',
  'language-not-supported': 'La dictée en français n’est pas disponible sur cet appareil.',
}

const join = (a: string, b: string) => [a.trim(), b.trim()].filter(Boolean).join(' ')

/** Dictée en français. `onText` reçoit tout le texte à jour, `onDone` le texte final après stop(). */
export function useDictation(onText: (text: string) => void, onDone: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rec = useRef<Recognition | null>(null)
  const stopTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const finish = useRef<() => void>(() => {})
  const callbacks = useRef({ onText, onDone })
  useEffect(() => {
    callbacks.current = { onText, onDone }
  })

  const start = useCallback((initial: string) => {
    if (!Recognizer || rec.current) return
    const r = new Recognizer()
    rec.current = r
    let settled = initial // texte déjà acquis
    let session = '' // texte de l'écoute en cours
    let stopping = false
    let failed = false

    const end = () => {
      if (rec.current !== r) return
      rec.current = null
      clearTimeout(stopTimer.current)
      setListening(false)
      if (stopping && !failed) callbacks.current.onDone(join(settled, session))
    }

    r.lang = 'fr-FR'
    // Sur Android, l'écoute continue répète les phrases : on enchaîne des écoutes courtes.
    r.continuous = !isAndroid
    r.interimResults = true
    r.onresult = (e) => {
      if (rec.current !== r) return
      session = Array.from(e.results).reduce((t, x) => join(t, x[0]?.transcript ?? ''), '')
      callbacks.current.onText(join(settled, session))
    }
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      failed = true
      setError(ERRORS[e.error] ?? 'La dictée s’est interrompue. Réessaie ou écris ta demande.')
    }
    r.onend = () => {
      if (rec.current !== r) return
      if (stopping || failed) return end()
      // Sur iPhone, une écoute relancée peut rester muette (WebKit 321436) : le texte déjà dicté reste affiché.
      if (isIPhone) return end()
      // Ailleurs, le navigateur coupe après un silence : on reprend tant que la personne n'a pas terminé.
      settled = join(settled, session)
      session = ''
      try {
        r.start()
      } catch {
        end()
      }
    }
    finish.current = () => {
      stopping = true
      r.stop()
      // Certains navigateurs n'envoient pas toujours la fin d'écoute.
      stopTimer.current = setTimeout(end, 2000)
    }

    setError(null)
    try {
      r.start()
      setListening(true)
    } catch {
      rec.current = null
      setError('La dictée n’a pas pu démarrer. Réessaie.')
    }
  }, [])

  const stop = useCallback(() => finish.current(), [])

  /** Arrête l'écoute sans appeler `onDone`. */
  const cancel = useCallback(() => {
    const r = rec.current
    rec.current = null
    clearTimeout(stopTimer.current)
    r?.abort()
    setListening(false)
  }, [])

  useEffect(() => cancel, [cancel])

  return { listening, error, start, stop, cancel }
}
