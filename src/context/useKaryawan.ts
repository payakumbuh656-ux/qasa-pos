import { createContext, useContext } from 'react'
import type { Izin, KunciIzin } from '../types'

export interface SesiKaryawan {
  token: string
  id: number
  nama: string
  jabatan: string
  izin: Izin
}

export interface KaryawanValue {
  karyawan: SesiKaryawan | null
  token: string | null
  boleh: (izin: KunciIzin) => boolean
  masuk: (id: number, pin: string) => Promise<void>
  buatPemilik: (nama: string, pin: string) => Promise<void>
  kunci: () => Promise<void>
  /** dipanggil saat server bilang sesi habis */
  hapusSesi: () => void
}

export const KaryawanContext = createContext<KaryawanValue | null>(null)

export function useKaryawan() {
  const ctx = useContext(KaryawanContext)
  if (!ctx) throw new Error('useKaryawan harus di dalam KaryawanProvider')
  return ctx
}
