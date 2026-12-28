import { useEffect, useRef, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { Archive, KanbanSquare, LogOut, Moon, Settings, Sun, Trash2, UserRound, X } from 'lucide-react'
import type { Profile } from '../lib/types'
import { Avatar } from './ui'

const row = 'flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-medium transition'
const idle = 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'

function MenuLink({ to, icon, children, onClick }: { to: string; icon: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <NavLink to={to} end onClick={onClick} className={({ isActive }) => `${row} ${isActive ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white' : idle}`}>
      {icon}
      {children}
    </NavLink>
  )
}

/** Menu du téléphone : les pages, puis les options du profil (compte, thème, déconnexion). */
export function MobileMenu({
  open,
  onClose,
  profile,
  dark,
  onToggleTheme,
  onAccount,
  onSignOut,
}: {
  open: boolean
  onClose: () => void
  profile: Profile | null
  dark: boolean
  onToggleTheme: () => void
  onAccount: () => void
  onSignOut: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!open) return
    const el = ref.current
    el?.showModal()
    // Écran agrandi (rotation, fenêtre) : le menu classique reprend la main.
    const desktop = matchMedia('(min-width: 48rem)')
    const onChange = () => desktop.matches && onClose()
    desktop.addEventListener('change', onChange)
    return () => {
      desktop.removeEventListener('change', onChange)
      el?.close()
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label="Menu"
      onClose={() => !ref.current?.open && onClose()}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(20rem,86vw)] max-w-none animate-[slidein_.18s_ease-out] bg-white text-zinc-900 shadow-2xl backdrop:bg-zinc-950/40 motion-reduce:animate-none dark:bg-zinc-900 dark:text-zinc-100"
    >
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="flex items-center gap-3 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <Avatar profile={profile} size={36} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{profile?.full_name}</p>
            <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{profile?.email}</p>
          </div>
          <button className="btn-ghost -mr-1 size-11 shrink-0 p-0" onClick={onClose} aria-label="Fermer le menu">
            <X size={20} />
          </button>
        </div>
        <nav className="space-y-0.5 p-2" aria-label="Pages">
          <MenuLink to="/" icon={<KanbanSquare size={18} />} onClick={onClose}>
            Tableau
          </MenuLink>
          <MenuLink to="/archives" icon={<Archive size={18} />} onClick={onClose}>
            Archives
          </MenuLink>
          <MenuLink to="/corbeille" icon={<Trash2 size={18} />} onClick={onClose}>
            Corbeille
          </MenuLink>
          {profile?.role === 'admin' && (
            <MenuLink to="/admin" icon={<Settings size={18} />} onClick={onClose}>
              Administration
            </MenuLink>
          )}
        </nav>
        <div className="space-y-0.5 border-t border-zinc-100 p-2 dark:border-zinc-800">
          <button
            className={`${row} ${idle}`}
            onClick={() => {
              onClose()
              onAccount()
            }}
          >
            <UserRound size={18} /> Mon compte
          </button>
          <button className={`${row} ${idle}`} onClick={onToggleTheme}>
            {dark ? <Sun size={18} /> : <Moon size={18} />} {dark ? 'Passer en thème clair' : 'Passer en thème sombre'}
          </button>
          <button className={`${row} text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10`} onClick={onSignOut}>
            <LogOut size={18} /> Se déconnecter
          </button>
        </div>
      </div>
    </dialog>
  )
}
