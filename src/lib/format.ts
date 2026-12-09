export const rupiah = (n: number) => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID')

export const angka = (n: number, desimal = 2) =>
  (Number(n) || 0).toLocaleString('id-ID', { maximumFractionDigits: desimal })

export const jam = (iso: string) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })

export const tanggalJam = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** YYYY-MM-DD menurut jam lokal */
export const isoTanggal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const labelMetode: Record<string, string> = { tunai: 'Tunai', kartu: 'Kartu', qris: 'QRIS', lainnya: 'Lainnya' }
export const labelTipe: Record<string, string> = { dine_in: 'Dine In', take_away: 'Take Away' }

export function pesanError(e: unknown) {
  const m = ((e as { message?: string })?.message ?? String(e)).replace(/^.*?ERROR:\s*/, '')
  // sesi PIN karyawan habis -> kembali ke layar PIN
  if (m.includes('Sesi karyawan berakhir')) window.dispatchEvent(new Event('qasa-sesi-habis'))
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Koneksi internet terputus. Periksa jaringan lalu coba lagi.'
  if (/permission denied/i.test(m)) return 'Akses ditolak oleh database.'
  if (/violates check constraint/i.test(m)) return 'Data tidak valid, periksa kembali isian.'
  if (/duplicate key/i.test(m)) return 'Data yang sama sudah ada.'
  return m
}

/** Kunci unik untuk satu kali checkout (mencegah transaksi dobel saat klik ganda / koneksi putus) */
export const kunciBaru = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
      })
