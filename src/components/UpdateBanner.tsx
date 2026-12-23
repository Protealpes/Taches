import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'

const current = () => document.querySelector<HTMLScriptElement>('script[type=module][src*="/assets/"]')?.getAttribute('src') ?? null

/** Vérifie régulièrement si une nouvelle version a été mise en ligne et propose de recharger. */
export function UpdateBanner() {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    const mine = current()
    if (!mine) return
    let stop = false
    async function check() {
      try {
        const html = await (await fetch('/', { cache: 'no-store' })).text()
        const live = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
        if (!stop && live && live !== mine) setAvailable(true)
      } catch {
        /* hors ligne : on réessaiera */
      }
    }
    const id = setInterval(check, 2 * 60_000)
    const onFocus = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      stop = true
      clearInterval(id)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [])
  if (!available) return null
  return (
    <button
      onClick={() => location.reload()}
      className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
    >
      <RefreshCw size={14} /> Nouvelle version disponible : recharger
    </button>
  )
}
