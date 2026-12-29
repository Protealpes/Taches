import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { FileText, ImageIcon, Paperclip, X } from 'lucide-react'
import { INLINE_RE, formatSize, inlineToken } from '../lib/attachments'

/** Affiche la description avec les images collées. */
const URL_RE = /(https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?])|(www\.[^\s<>"')\]]+[^\s<>"')\].,;:!?])/g

/** Texte avec liens cliquables (ouverts dans un nouvel onglet). */
function Linkified({ text }: { text: string }) {
  const out: React.ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(URL_RE)) {
    if (m.index! > last) out.push(text.slice(last, m.index))
    const href = m[0].startsWith('www.') ? `https://${m[0]}` : m[0]
    out.push(
      <a key={m.index} href={href} target="_blank" rel="noreferrer noopener" className="break-all text-blue-600 underline decoration-blue-300 underline-offset-2 hover:decoration-blue-600 dark:text-blue-400" onClick={(e) => e.stopPropagation()}>
        {m[0]}
      </a>,
    )
    last = m.index! + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return <>{out}</>
}

export function DescriptionView({ text, urls, placeholder, className = 'text-sm leading-relaxed' }: { text: string; urls: Record<string, string>; placeholder?: string; className?: string }) {
  if (!text.trim()) return <p className={`${className} text-zinc-400`}>{placeholder}</p>
  const parts: React.ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(INLINE_RE)) {
    if (m.index! > last) parts.push(<Linkified text={text.slice(last, m.index)} />)
    const url = urls[m[2]!]
    parts.push(
      url ? (
        <a key={m.index} href={url} target="_blank" rel="noreferrer" className="my-2 block" onClick={(e) => e.stopPropagation()}>
          <img src={url} alt={m[1]} className="max-h-80 max-w-full rounded-lg border border-zinc-200 dark:border-zinc-800" />
        </a>
      ) : (
        <span key={m.index} className="my-2 flex h-20 w-32 items-center justify-center rounded-lg bg-zinc-100 text-zinc-400 dark:bg-zinc-800">
          <ImageIcon size={18} />
        </span>
      ),
    )
    last = m.index! + m[0].length
  }
  if (last < text.length) parts.push(<Linkified text={text.slice(last)} />)
  return (
    <div className={`${className} break-words whitespace-pre-wrap`}>
      {parts.map((p, i) => (
        <Fragment key={i}>{p}</Fragment>
      ))}
    </div>
  )
}

/** Zone de saisie qui accepte le collage et le glisser-déposer d'images. */
export function DescriptionEditor({
  value,
  onChange,
  onImages,
  onBlur,
  autoFocus,
  onEnter,
  id,
  className,
  placeholder = 'Ajouter des détails… (tu peux coller des images)',
}: {
  value: string
  onChange: (v: string) => void
  onImages: (files: File[]) => Promise<{ id: string; name: string }[]>
  onBlur?: () => void
  autoFocus?: boolean
  /** Entrée enregistre (Maj+Entrée pour aller à la ligne) */
  onEnter?: () => void
  id?: string
  /** Remplace le style de la zone (pour qu'elle soit identique à l'affichage) */
  className?: string
  placeholder?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [busy, setBusy] = useState(false)
  // À l'ouverture, le curseur se place à la fin du texte
  useLayoutEffect(() => {
    const el = ref.current
    if (el && autoFocus) el.setSelectionRange(el.value.length, el.value.length)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // La zone grandit avec le texte : pas de barre de défilement, le texte ne bouge pas
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !className) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value, className])

  async function insertImages(files: File[]) {
    const el = ref.current
    const start = el?.selectionStart ?? value.length
    const end = el?.selectionEnd ?? value.length
    setBusy(true)
    try {
      const done = await onImages(files)
      const tokens = done.map((d) => inlineToken(d.id, d.name)).join('\n')
      const before = value.slice(0, start)
      const sep1 = before && !before.endsWith('\n') ? '\n' : ''
      const next = `${before}${sep1}${tokens}\n${value.slice(end)}`
      onChange(next)
    } finally {
      setBusy(false)
    }
  }

  function filesFrom(dt: DataTransfer | null) {
    return Array.from(dt?.files ?? []).filter((f) => f.type.startsWith('image/'))
  }

  return (
    <div className="relative">
      <textarea
        ref={ref}
        id={id}
        autoFocus={autoFocus}
        className={className ?? 'input min-h-28 resize-y leading-relaxed'}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (onEnter && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            onEnter()
          }
        }}
        onPaste={(e) => {
          const files = filesFrom(e.clipboardData)
          if (files.length) {
            e.preventDefault()
            insertImages(files)
          }
        }}
        onDrop={(e) => {
          const files = filesFrom(e.dataTransfer)
          if (files.length) {
            e.preventDefault()
            insertImages(files)
          }
        }}
      />
      {busy && <span className="absolute right-3 bottom-3 text-xs text-zinc-400">Envoi de l’image…</span>}
    </div>
  )
}

export interface FileItem {
  id: string
  name: string
  size: number | null
  mime: string | null
  url?: string
}

export function AttachmentList({ items, onAdd, onRemove, canRemove }: { items: FileItem[]; onAdd: (files: File[]) => void; onRemove: (id: string) => void; canRemove?: (id: string) => boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="space-y-2">
      {items.length > 0 && (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {items.map((f) => (
            <li key={f.id} className="group flex items-center gap-2.5 rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
              {f.mime?.startsWith('image/') && f.url ? (
                <img src={f.url} alt="" className="size-9 shrink-0 rounded object-cover" />
              ) : (
                <span className="flex size-9 shrink-0 items-center justify-center rounded bg-zinc-100 text-zinc-500 dark:bg-zinc-800">
                  <FileText size={16} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                {f.url ? (
                  <a href={f.url} target="_blank" rel="noreferrer" className="block truncate text-xs font-medium hover:underline">
                    {f.name}
                  </a>
                ) : (
                  <p className="truncate text-xs font-medium">{f.name}</p>
                )}
                <p className="text-[11px] text-zinc-400">{formatSize(f.size)}</p>
              </div>
              {(!canRemove || canRemove(f.id)) && (
                <button type="button" className="btn-ghost p-1 opacity-0 pointer-coarse:opacity-100 group-hover:opacity-100 hover:text-red-600" title="Retirer" onClick={() => onRemove(f.id)}>
                  <X size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length) onAdd(files)
        }}
      />
      <button type="button" className="btn-outline py-1.5 text-xs" onClick={() => input.current?.click()}>
        <Paperclip size={13} /> Ajouter une pièce jointe
      </button>
    </div>
  )
}
