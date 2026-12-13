import { createContext, useContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Profile } from '../types'

export interface AuthValue {
  session: Session | null
  profile: Profile | null
  loading: boolean
  masuk: (usernameAtauEmail: string, password: string, ingat: boolean) => Promise<void>
  masukGoogle: () => Promise<void>
  pesanAkun: string | null
  keluar: () => Promise<void>
}

export const AuthContext = createContext<AuthValue | null>(null)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider')
  return ctx
}
