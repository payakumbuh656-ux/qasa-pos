/**
 * Export CSV yang langsung rapi saat dibuka di Excel (setelan Indonesia) maupun Google Sheets:
 * - pemisah titik koma (;) — Excel berbahasa Indonesia memakai ; sebagai pemisah daftar
 * - BOM UTF-8 supaya huruf seperti "é" atau "—" tidak rusak
 * - angka tanpa titik ribuan, desimal pakai koma (0,5) supaya tetap bisa dijumlah
 * - teks yang diawali = + - @ diberi tanda kutip satu: mencegah "CSV injection"
 *   (nama pelanggan seperti =HYPERLINK(...) tidak dijalankan sebagai rumus)
 */
export interface KolomCsv<T> {
  judul: string
  nilai: (baris: T) => string | number | boolean | null | undefined
}

const PEMISAH = ';'

function sel(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v).replace('.', ',') : ''
  if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak'
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function buatCsv<T>(kolom: KolomCsv<T>[], baris: T[]): string {
  const kepala = kolom.map((k) => sel(k.judul)).join(PEMISAH)
  const isi = baris.map((b) => kolom.map((k) => sel(k.nilai(b))).join(PEMISAH))
  return [kepala, ...isi].join('\r\n')
}

/** Mengunduh file .csv; mengembalikan false kalau tidak ada data */
export function unduhCsv<T>(namaFile: string, kolom: KolomCsv<T>[], baris: T[]): boolean {
  if (!baris.length) return false
  const blob = new Blob(['﻿' + buatCsv(kolom, baris)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = namaFile.endsWith('.csv') ? namaFile : `${namaFile}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

/** "2026-12-13 14:05" — format yang dikenali Excel & Sheets sebagai tanggal-jam (WIB) */
export function waktuCsv(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000)
  return d.toISOString().slice(0, 16).replace('T', ' ')
}
