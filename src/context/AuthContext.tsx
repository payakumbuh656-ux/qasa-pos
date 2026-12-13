import { useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Profile } from '../types'
import { AuthContext } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [pesanAkun, setPesanAkun] = useState<string | null>(null)

  useEffect(() => {
    async function init() {
      // "Ingat saya" tidak dicentang: sesi berakhir saat browser ditutup
      if (localStorage.getItem('qasa_tidak_ingat') && !sessionStorage.getItem('qasa_aktif')) {
        localStorage.removeItem('qasa_tidak_ingat')
        await supabase.auth.signOut()
      }
      const { data } = await supabase.auth.getSession()
      setSession(data.session)
      if (!data.session) setLoading(false)
    }
    init()
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      if (!s) {
        setProfile(null)
        setLoading(false)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  // ambil profil (nama & role) setiap kali user berganti
  const userId = session?.user.id
  const email = session?.user.email
  useEffect(() => {
    if (!userId) return
    supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single()
      .then(async ({ data, error }) => {
        const p = data as Profile | null
        if (error && error.code !== 'PGRST116') {
          setPesanAkun(`Gagal memuat profil: ${error.message}`)
          await supabase.auth.signOut()
          return
        }
        if (!p || !p.aktif) {
          // akun baru (mis. dari Google) menunggu persetujuan admin
          setPesanAkun(`Akun ${email} belum diaktifkan. Minta admin mengaktifkannya di Pengaturan > Pengguna.`)
          await supabase.auth.signOut()
          return
        }
        setPesanAkun(null)
        setProfile(p)
        setLoading(false)
      })
  }, [userId, email])

  async function masuk(usernameAtauEmail: string, password: string, ingat: boolean) {
    let email = usernameAtauEmail.trim()
    if (!email.includes('@')) {
      const { data, error } = await supabase.rpc('email_dari_username', { p_username: email })
      if (error || !data) throw new Error('Username atau password salah')
      email = data as string
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw new Error('Username atau password salah')
    sessionStorage.setItem('qasa_aktif', '1')
    if (ingat) localStorage.removeItem('qasa_tidak_ingat')
    else localStorage.setItem('qasa_tidak_ingat', '1')
  }

  async function masukGoogle() {
    sessionStorage.setItem('qasa_aktif', '1')
    localStorage.removeItem('qasa_tidak_ingat')
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/kasir`, queryParams: { prompt: 'select_account' } },
    })
    if (error) throw new Error('Login Google belum aktif. Cek pengaturan provider Google di Supabase.')
  }

  async function keluar() {
    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider value={{ session, profile, loading, masuk, masukGoogle, keluar, pesanAkun }}>
      {children}
    </AuthContext.Provider>
  )
}
