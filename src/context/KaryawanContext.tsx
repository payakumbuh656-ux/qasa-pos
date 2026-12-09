import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { Izin, KunciIzin } from '../types'

export interface SesiKaryawan {
  token: string
  id: number
  nama: string
  jabatan: string
  izin: Izin
}

interface KaryawanValue {
  karyawan: SesiKaryawan | null
  token: string | null
  boleh: (izin: KunciIzin) => boolean
  masuk: (id: number, pin: string) => Promise<void>
  buatPemilik: (nama: string, pin: string) => Promise<void>
  kunci: () => Promise<void>
  /** dipanggil saat server bilang sesi habis */
  hapusSesi: () => void
}

const KUNCI = 'qasa_karyawan'
const KaryawanContext = createContext<KaryawanValue | null>(null)

function bacaSesi(): SesiKaryawan | null {
  try {
    return JSON.parse(localStorage.getItem(KUNCI) ?? 'null')
  } catch {
    return null
  }
}

export function KaryawanProvider({ children }: { children: ReactNode }) {
  const [karyawan, setKaryawan] = useState<SesiKaryawan | null>(bacaSesi)

  useEffect(() => {
    const habis = () => simpan(null)
    window.addEventListener('qasa-sesi-habis', habis)
    return () => window.removeEventListener('qasa-sesi-habis', habis)
  }, [])

  // Izin bisa diubah pemilik saat karyawan sedang bertugas: ambil data terbaru
  // saat aplikasi dibuka, saat jendela kembali aktif, dan tiap 1 menit.
  const tokenAktif = karyawan?.token
  useEffect(() => {
    if (!tokenAktif) return
    const segarkan = async () => {
      const { data, error } = await supabase.rpc('sesi_saya', { p_token: tokenAktif })
      if (error) {
        if (error.message.includes('Sesi karyawan berakhir') || error.message.includes('belum aktif')) simpan(null)
        return
      }
      const baru = data as SesiKaryawan
      setKaryawan((lama) => {
        if (!lama || lama.token !== tokenAktif) return lama
        const gabung = { ...lama, nama: baru.nama, jabatan: baru.jabatan, izin: baru.izin }
        localStorage.setItem(KUNCI, JSON.stringify(gabung))
        return gabung
      })
    }
    segarkan()
    const t = window.setInterval(segarkan, 60_000)
    window.addEventListener('focus', segarkan)
    return () => { window.clearInterval(t); window.removeEventListener('focus', segarkan) }
  }, [tokenAktif])

  function simpan(s: SesiKaryawan | null) {
    setKaryawan(s)
    if (s) localStorage.setItem(KUNCI, JSON.stringify(s))
    else localStorage.removeItem(KUNCI)
  }

  async function masuk(id: number, pin: string) {
    const { data, error } = await supabase.rpc('masuk_karyawan', { p_id: id, p_pin: pin })
    if (error) throw new Error(error.message)
    // gagal (PIN salah / terkunci) dikembalikan sebagai {error} supaya hitungan percobaan tersimpan
    if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error)
    simpan(data as SesiKaryawan)
  }

  async function buatPemilik(nama: string, pin: string) {
    const { data, error } = await supabase.rpc('buat_pemilik', { p_nama: nama, p_pin: pin })
    if (error) throw new Error(error.message)
    simpan(data as SesiKaryawan)
  }

  async function kunci() {
    if (karyawan) await supabase.rpc('keluar_karyawan', { p_token: karyawan.token })
    simpan(null)
  }

  const boleh = (izin: KunciIzin) => Boolean(karyawan?.izin?.[izin])

  return (
    <KaryawanContext.Provider
      value={{ karyawan, token: karyawan?.token ?? null, boleh, masuk, buatPemilik, kunci, hapusSesi: () => simpan(null) }}
    >
      {children}
    </KaryawanContext.Provider>
  )
}

export function useKaryawan() {
  const ctx = useContext(KaryawanContext)
  if (!ctx) throw new Error('useKaryawan harus di dalam KaryawanProvider')
  return ctx
}
