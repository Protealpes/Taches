import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { LogOut, Moon, Sun } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Avatar } from './ui'
import { AccountDialog } from './AccountDialog'
import { UpdateBanner } from './UpdateBanner'

export function Shell({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const [dark, setDark] = useState(document.documentElement.classList.contains('dark'))
  const [account, setAccount] = useState(false)

  function toggleTheme() {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('theme', next ? 'dark' : 'light')
  }

  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-2.5 py-1.5 text-sm font-medium transition ${isActive ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white' : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'}`

  return (
    <div className="flex h-screen flex-col">
      <UpdateBanner />
      <header className="flex h-14 shrink-0 items-center gap-4 border-b border-zinc-200/80 bg-white/80 px-6 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/80">
        <div className="flex items-center gap-2">
          <img src="/favicon.svg" className="size-6" alt="" />
          <span className="text-sm font-semibold">Tâches</span>
          <span className="h-5 w-px bg-zinc-200 dark:bg-zinc-800" />
          {/* Logo Protéalpes (servi par protealpes.com) : version noire en clair, blanche en sombre */}
          <img src="https://protealpes.com/wp-content/uploads/2024/07/protealpes-noir.svg" alt="Protéalpes" className="h-5 w-auto dark:hidden" />
          <img src="https://protealpes.com/wp-content/uploads/2025/02/428-Logo_protealpes_blanc_No_marge.svg" alt="Protéalpes" className="hidden h-5 w-auto dark:block" />
        </div>
        <nav className="ml-4 flex gap-1">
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
        <div className="ml-auto flex items-center gap-1">
          <button className="btn-ghost p-2" onClick={toggleTheme} title="Thème clair / sombre">
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button className="btn-ghost gap-2 py-1.5" onClick={() => setAccount(true)}>
            <Avatar profile={profile} size={24} />
            <span className="hidden sm:inline">{profile?.full_name}</span>
          </button>
          <button className="btn-ghost p-2" title="Se déconnecter" onClick={() => supabase.auth.signOut()}>
            <LogOut size={16} />
          </button>
        </div>
      </header>
      <main className="min-h-0 flex-1">{children}</main>
      <AccountDialog open={account} onClose={() => setAccount(false)} />
    </div>
  )
}
