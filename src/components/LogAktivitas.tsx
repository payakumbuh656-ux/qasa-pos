import { useEffect, useMemo, useState } from 'react'
import { History, RefreshCcw } from 'lucide-react'
import { useKaryawan } from '../context/useKaryawan'
import { supabase } from '../lib/supabase'
import { pesanError, rupiah, tanggalJam } from '../lib/format'
import { DAFTAR_IZIN, type LogAktivitas as TLog } from '../types'

const NAMA_TABEL: Record<string, string> = {
  kategori: 'kategori', produk: 'menu', resep: 'resep', bahan: 'bahan', pelanggan: 'pelanggan',
  pengaturan: 'pengaturan toko', karyawan: 'karyawan', profiles: 'akun perangkat', sesi_kas: 'kas', transaksi: 'transaksi',
}
const KATA_AKSI: Record<string, string> = { tambah: 'Menambah', ubah: 'Mengubah', hapus: 'Menghapus' }
const AKSI_KHUSUS: Record<string, string> = {
  masuk: 'Mulai bertugas (masuk PIN)', pin_dikunci: 'PIN dikunci, salah 5 kali',
  buka_kas: 'Membuka kas', tutup_kas: 'Menutup kas', batal: 'Membatalkan transaksi',
}
const LABEL_KOLOM: Record<string, string> = {
  nama: 'Nama', harga: 'Harga', aktif: 'Status', stok_min: 'Batas menipis', harga_satuan: 'Modal/satuan', satuan: 'Satuan',
  izin: 'Hak akses', pin: 'PIN', jabatan: 'Jabatan', kategori_id: 'Kategori', sku: 'SKU', gambar_url: 'Foto',
  pajak_persen: 'Tarif pajak', pajak_aktif: 'PPN otomatis', footer_struk: 'Pesan struk', nama_toko: 'Nama toko',
  alamat: 'Alamat', telepon: 'Telepon', role: 'Peran', catatan: 'Catatan', ikon: 'Ikon', urutan: 'Urutan', resep: 'Resep',
  modal_awal: 'Modal awal', kas_seharusnya: 'Seharusnya', kas_fisik: 'Di laci', selisih: 'Selisih', total: 'Total', alasan: 'Alasan',
}
const UANG = ['harga', 'modal_awal', 'kas_seharusnya', 'kas_fisik', 'selisih', 'total', 'harga_satuan']
const FILTER = [
  { id: 'semua', label: 'Semua', tabel: null },
  { id: 'menu', label: 'Menu & stok', tabel: ['produk', 'resep', 'kategori', 'bahan'] },
  { id: 'kas', label: 'Kas & transaksi', tabel: ['sesi_kas', 'transaksi'] },
  { id: 'orang', label: 'Karyawan & akun', tabel: ['karyawan', 'profiles', 'pelanggan', 'pengaturan'] },
] as const

function nilai(kolom: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '–'
  if (kolom === 'izin' && typeof v === 'object') {
    const on = DAFTAR_IZIN.filter((i) => (v as Record<string, boolean>)[i.kunci]).map((i) => i.pendek)
    return on.length ? on.join(', ') : 'tanpa izin'
  }
  if (kolom === 'resep' && Array.isArray(v)) {
    return v.map((r: { bahan: string; qty: number }) => `${r.bahan} ${Number(r.qty).toLocaleString('id-ID')}`).join(', ')
  }
  if (kolom === 'gambar_url') return 'foto'
  if (kolom === 'aktif') return v ? 'Aktif' : 'Nonaktif'
  if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak'
  if (kolom === 'pajak_persen') return `${v}%`
  if (UANG.includes(kolom) && !isNaN(Number(v))) return rupiah(Number(v))
  return String(v)
}

function detail(l: TLog): string[] {
  const p = l.perubahan
  if (!p) return []
  if (l.aksi === 'ubah') {
    return Object.entries(p).map(([k, d]) => {
      const { dari, ke } = d as { dari: unknown; ke: unknown }
      if (k === 'pin') return 'PIN diganti'
      if (k === 'resep') return `Resep: ${nilai('resep', ke)}`
      return `${LABEL_KOLOM[k] ?? k}: ${nilai(k, dari)} → ${nilai(k, ke)}`
    })
  }
  if (l.aksi === 'tambah' || l.aksi === 'hapus') {
    if (l.tabel === 'resep') return [`Resep: ${nilai('resep', (p.resep as { ke: unknown })?.ke)}`]
    const penting = ['harga', 'satuan', 'telepon', 'jabatan', 'role', 'izin'].filter((k) => k in p)
    return penting.map((k) => `${LABEL_KOLOM[k]}: ${nilai(k, p[k])}`)
  }
  return Object.entries(p).map(([k, v]) => `${LABEL_KOLOM[k] ?? k}: ${nilai(k, v)}`)
}

const TANPA_LOG: TLog[] = []

/** Riwayat siapa mengubah apa (izin: pengaturan) */
export default function LogAktivitas() {
  const { token } = useKaryawan()
  const [batas, setBatas] = useState(100)
  const [filter, setFilter] = useState<(typeof FILTER)[number]['id']>('semua')
  const [versi, setVersi] = useState(0)
  const kunci = `${batas}|${versi}`
  const [hasil, setHasil] = useState<{ kunci: string; log: TLog[]; error: string } | null>(null)
  const memuat = hasil?.kunci !== kunci
  const log = hasil?.log ?? TANPA_LOG
  const error = hasil?.error ?? ''
  const muat = () => setVersi((v) => v + 1)

  useEffect(() => {
    let aktif = true
    supabase.rpc('riwayat_aktivitas', { p_token: token, p_batas: batas }).then(({ data, error }) => {
      if (!aktif) return
      setHasil((lama) => ({ kunci, log: error ? lama?.log ?? [] : (data as TLog[]) ?? [], error: error ? pesanError(error) : '' }))
    })
    return () => { aktif = false }
  }, [token, batas, kunci])

  const tampil = useMemo(() => {
    const f = FILTER.find((x) => x.id === filter)!
    return f.tabel ? log.filter((l) => (f.tabel as readonly string[]).includes(l.tabel)) : log
  }, [log, filter])

  return (
    <section className="panel-kartu" style={{ marginTop: 18 }}>
      <div className="panel-kepala-baris">
        <h3><History size={18} /> Log aktivitas</h3>
        <div className="aksi-baris">
          <div className="segmen kecil">
            {FILTER.map((f) => (
              <button key={f.id} className={filter === f.id ? 'aktif' : ''} onClick={() => setFilter(f.id)}>{f.label}</button>
            ))}
          </div>
          <button className="icon-btn" title="Muat ulang" onClick={() => muat()}><RefreshCcw size={16} /></button>
        </div>
      </div>
      <p className="hint" style={{ marginTop: -4, marginBottom: 10 }}>
        Tercatat otomatis oleh database: siapa mengubah harga, resep, stok master, karyawan, kas, dan pembatalan. Tidak bisa diedit atau dihapus dari aplikasi.
      </p>
      {error && <div className="alert error">{error}</div>}
      <div className="tabel-wrap datar log-wrap">
        <table className="tabel">
          <thead><tr><th style={{ width: 150 }}>Waktu</th><th style={{ width: 120 }}>Oleh</th><th>Aktivitas</th><th>Detail</th></tr></thead>
          <tbody>
            {!memuat && tampil.length === 0 && <tr><td colSpan={4} className="kosong kecil">Belum ada aktivitas</td></tr>}
            {tampil.map((l) => (
              <tr key={l.id}>
                <td className="muted">{tanggalJam(l.waktu)}</td>
                <td><b>{l.oleh}</b></td>
                <td>
                  {AKSI_KHUSUS[l.aksi] ?? `${KATA_AKSI[l.aksi] ?? l.aksi} ${NAMA_TABEL[l.tabel] ?? l.tabel}`}
                  {l.nama && <> <b>{l.nama}</b></>}
                </td>
                <td className="log-detail">{detail(l).map((d, i) => <div key={i}>{d}</div>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {log.length >= batas && batas < 500 && (
        <button className="btn btn-outline btn-sm" style={{ marginTop: 10 }} onClick={() => setBatas(500)}>Tampilkan lebih banyak</button>
      )}
    </section>
  )
}
