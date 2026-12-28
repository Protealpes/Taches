import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { DataProvider } from './lib/data'
import { supabase } from './lib/supabase'
import { Login } from './pages/Login'
import { BoardPage } from './pages/BoardPage'
import { AdminPage } from './pages/AdminPage'
import { TrashPage } from './pages/TrashPage'
import { Shell } from './components/Shell'
import { VoicePage } from './pages/VoicePage'
import { InstallPage } from './pages/InstallPage'
import { ResetPassword } from './pages/ResetPassword'

// Page d'arrivée, lue une seule fois : l'installation change l'adresse sans quitter la page.
const entry = location.pathname

export default function App() {
  const { session, profile, loading } = useAuth()

  if (entry === '/nouveau-mot-de-passe') return <ResetPassword />
  if (entry === '/installer') return <InstallPage />

  if (loading) return <div className="flex h-screen items-center justify-center text-sm text-zinc-400">Chargement…</div>
  if (!session) return <Login />
  if (!profile) return <div className="flex h-screen items-center justify-center text-sm text-zinc-400">Chargement du profil…</div>
  if (!profile.active)
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 text-sm text-zinc-500">
        <p>Ce compte est désactivé. Contacte un administrateur.</p>
        <button className="btn-outline" onClick={() => supabase.auth.signOut({ scope: 'local' })}>
          Se déconnecter
        </button>
      </div>
    )

  // Raccourci « Nouvelle tâche » du téléphone
  if (entry === '/dictee') return <VoicePage />

  return (
    <BrowserRouter>
      <DataProvider>
        <Shell>
          <Routes>
            <Route path="/" element={<BoardPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/corbeille" element={<TrashPage key="trash" mode="trash" />} />
            <Route path="/archives" element={<TrashPage key="archive" mode="archive" />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      </DataProvider>
    </BrowserRouter>
  )
}
