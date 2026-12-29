import { useCallback, useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { LogOut, Menu, Moon, Sun } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Avatar } from './ui'
import { AccountDialog } from './AccountDialog'
import { MobileMenu } from './MobileMenu'
import { UpdateBanner } from './UpdateBanner'

export function Shell({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const [dark, setDark] = useState(document.documentElement.classList.contains('dark'))
  const [account, setAccount] = useState(false)
  const [menu, setMenu] = useState(false)
  const closeMenu = useCallback(() => setMenu(false), [])
  const signOut = () => supabase.auth.signOut({ scope: 'local' })

  function toggleTheme() {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('theme', next ? 'dark' : 'light')
  }

  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-2.5 py-1.5 text-sm font-medium transition ${isActive ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white' : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'}`

  return (
    <div className="flex h-dvh flex-col">
      <UpdateBanner />
      <header className="flex h-14 shrink-0 items-center gap-4 border-b border-zinc-200/80 bg-white/80 px-4 backdrop-blur md:px-6 dark:border-zinc-800 dark:bg-zinc-950/80">
        <div className="flex items-center gap-2">
          <img src="/favicon.svg" className="size-6" alt="" />
          <span className="text-sm font-semibold">Tâches</span>
          <span className="h-5 w-px bg-zinc-200 dark:bg-zinc-800" />
          {/* Logo Protéalpes (servi par protealpes.com) : noir en mode clair, inversé en blanc en mode sombre */}
          <img src="https://protealpes.com/wp-content/uploads/2024/07/protealpes-noir.svg" alt="Protéalpes" className="h-5 w-auto dark:invert" />
        </div>
        <nav className="ml-4 hidden gap-1 md:flex">
          <NavLink to="/" end className={link}>
            Tableau
          </NavLink>
          <NavLink to="/archives" className={link}>
            Archives
          </NavLink>
          <NavLink to="/corbeille" className={link}>
            Corbeille
          </NavLink>
          {profile?.role === 'admin' && (
            <NavLink to="/admin" className={link}>
              Administration
            </NavLink>
          )}
        </nav>
        <div className="ml-auto hidden items-center gap-1 md:flex">
          <button className="btn-ghost p-2" onClick={toggleTheme} title="Thème clair / sombre">
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button className="btn-ghost gap-2 py-1.5" onClick={() => setAccount(true)}>
            <Avatar profile={profile} size={24} />
            <span className="hidden lg:inline">{profile?.full_name}</span>
          </button>
          <button className="btn-ghost p-2" title="Se déconnecter" onClick={signOut}>
            <LogOut size={16} />
          </button>
        </div>
        <button className="btn-ghost -mr-2 ml-auto size-11 p-0 md:hidden" onClick={() => setMenu(true)} aria-label="Ouvrir le menu" aria-haspopup="dialog" aria-expanded={menu}>
          <Menu size={22} />
        </button>
      </header>
      <main className="min-h-0 flex-1">{children}</main>
      <MobileMenu open={menu} onClose={closeMenu} profile={profile} dark={dark} onToggleTheme={toggleTheme} onAccount={() => setAccount(true)} onSignOut={signOut} />
      <AccountDialog open={account} onClose={() => setAccount(false)} />
    </div>
  )
}
