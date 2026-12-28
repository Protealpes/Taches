import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { isAuthRetryableFetchError, type Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile } from './types'

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  refreshProfile: () => Promise<void>
}

const wait = () => new Promise((r) => setTimeout(r, 2000))

/** Session enregistrée. Sans réseau, on réessaie au lieu d'afficher la page de connexion : la session est toujours là. */
async function savedSession() {
  for (;;) {
    const { data, error } = await supabase.auth.getSession()
    if (!error || !isAuthRetryableFetchError(error)) return data.session
    await wait()
  }
}

const AuthContext = createContext<AuthState>({ session: null, profile: null, loading: true, refreshProfile: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  async function loadProfile(s: Session | null) {
    if (!s) {
      setProfile(null)
      return
    }
    for (;;) {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle()
      if (!error) return setProfile(data as Profile | null)
      await wait()
    }
  }

  useEffect(() => {
    savedSession().then(async (s) => {
      setSession(s)
      await loadProfile(s)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        // hors du callback pour éviter un blocage du client
        setTimeout(() => loadProfile(s), 0)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  return (
    <AuthContext.Provider value={{ session, profile, loading, refreshProfile: () => loadProfile(session) }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
