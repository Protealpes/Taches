import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Category, Profile } from '../lib/types'
import { initials } from '../lib/constants'

export function Avatar({ profile, size = 22 }: { profile?: Profile | null; size?: number }) {
  if (!profile) return null
  return (
    <span
      title={profile.full_name}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white dark:ring-zinc-900"
      style={{ width: size, height: size, fontSize: size * 0.42, background: profile.color }}
    >
      {initials(profile.full_name || profile.email)}
    </span>
  )
}

export function UrgentBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-600 ring-1 ring-red-600/15 ring-inset dark:bg-red-500/10 dark:text-red-400 dark:ring-red-400/20">
      <span className="size-1.5 rounded-full bg-red-500" />
      Urgent
    </span>
  )
}

export function CategoryBadge({ category }: { category?: Category | null }) {
  if (!category) return null
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
      <span className="size-1.5 rounded-full" style={{ background: category.color }} />
      {category.name}
    </span>
  )
}

export function Modal({ open, onClose, title, children, width = 'max-w-md' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-zinc-950/30 p-3 pb-10 sm:p-4 sm:pt-[8vh] sm:pb-10 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        role="dialog"
        className={`w-full ${width} rounded-xl border border-zinc-200 bg-white shadow-2xl shadow-zinc-950/10 dark:border-zinc-800 dark:bg-zinc-900`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 sm:px-5 py-3.5 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button className="btn-ghost -mr-2 p-1.5 pointer-coarse:size-10" onClick={onClose} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>
        <div className="p-4 sm:p-5">{children}</div>
      </div>
    </div>
  )
}

export function PersonSelect({
  value,
  onChange,
  profiles,
  placeholder = 'Personne',
  autoFocus,
}: {
  value: string | null
  onChange: (id: string | null) => void
  profiles: Profile[]
  placeholder?: string
  autoFocus?: boolean
}) {
  return (
    <select autoFocus={autoFocus} className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{placeholder}</option>
      {profiles
        .filter((p) => p.active)
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.full_name}
          </option>
        ))}
    </select>
  )
}

export function CategorySelect({ value, onChange, categories }: { value: string | null; onChange: (id: string | null) => void; categories: Category[] }) {
  return (
    <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Sans catégorie</option>
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
  tone = 'red',
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: ReactNode
  tone?: 'red' | 'accent'
  disabled?: boolean
}) {
  return (
    <label className={`flex items-center gap-2.5 text-sm select-none ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition disabled:cursor-not-allowed ${checked ? (tone === 'red' ? 'bg-red-500' : 'bg-accent') : 'bg-zinc-200 dark:bg-zinc-700'}`}
      >
        <span className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition ${checked ? 'translate-x-4' : ''}`} />
      </button>
      {label}
    </label>
  )
}

/** Zone de texte qui s'agrandit avec son contenu (pas de barre de défilement). Entrée appelle onEnter. */
export function AutoTextarea({ value, onChange, onEnter, onBlur, className = '', placeholder, autoFocus, maxLength }: { value: string; onChange: (v: string) => void; onEnter?: () => void; onBlur?: () => void; className?: string; placeholder?: string; autoFocus?: boolean; maxLength?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      autoFocus={autoFocus}
      maxLength={maxLength}
      placeholder={placeholder}
      className={`block w-full resize-none overflow-hidden ${className}`}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onBlur={onBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          onEnter?.()
        }
      }}
    />
  )
}
