import { useEffect, useMemo, useState } from 'react'
import { Crown, Pencil, Phone, Plus, Search, Trash2, Users } from 'lucide-react'
import Modal, { Konfirmasi } from '../components/Modal'
import StatCard from '../components/StatCard'
import { useKaryawan } from '../context/KaryawanContext'
import { supabase } from '../lib/supabase'
import { pesanError, rupiah, tanggalJam } from '../lib/format'
import { toast } from '../lib/toast'
import type { Pelanggan as TPelanggan } from '../types'

interface Statistik { jumlah: number; total: number; terakhir: string | null }

export default function Pelanggan() {
  const [list, setList] = useState<TPelanggan[]>([])
  const [stat, setStat] = useState<Record<number, Statistik>>({})
  const [cari, setCari] = useState('')
  const [edit, setEdit] = useState<Partial<TPelanggan> | null>(null)

  async function muat() {
    const [p, t] = await Promise.all([
      supabase.from('pelanggan').select('*').order('nama'),
      supabase.from('transaksi').select('pelanggan_id,total,created_at').eq('status', 'selesai').not('pelanggan_id', 'is', null),
    ])
    setList((p.data as TPelanggan[]) ?? [])
    const s: Record<number, Statistik> = {}
    for (const r of t.data ?? []) {
      const x = (s[r.pelanggan_id] ??= { jumlah: 0, total: 0, terakhir: null })
      x.jumlah++
      x.total += r.total
      if (!x.terakhir || r.created_at > x.terakhir) x.terakhir = r.created_at
    }
    setStat(s)
  }
  useEffect(() => { muat() }, [])

  const tampil = useMemo(() => {
    const q = cari.toLowerCase()
    return list.filter((p) => p.nama.toLowerCase().includes(q) || p.telepon?.includes(q))
  }, [list, cari])

  const terbaik = Object.entries(stat).sort((a, b) => b[1].total - a[1].total)[0]
  const namaTerbaik = terbaik ? list.find((p) => p.id === Number(terbaik[0]))?.nama : null

  return (
    <div className="halaman">
      <div className="halaman-kepala">
        <div>
          <h1 className="judul">Pelanggan</h1>
          <p className="muted">Data pelanggan tetap dan riwayat belanjanya.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEdit({})}><Plus size={17} /> Tambah Pelanggan</button>
      </div>

      <div className="stat-grid">
        <StatCard icon={Users} label="Total pelanggan" nilai={list.length} />
        <StatCard icon={Crown} label="Pelanggan terbaik" nilai={namaTerbaik ?? '-'} sub={terbaik ? rupiah(terbaik[1].total) : undefined} warna="oranye" />
      </div>

      <div className="toolbar">
        <div className="cari-input">
          <Search size={18} />
          <input placeholder="Cari nama atau no. HP..." value={cari} onChange={(e) => setCari(e.target.value)} />
        </div>
      </div>

      <div className="tabel-wrap">
        <table className="tabel">
          <thead>
            <tr><th>Nama</th><th>No. HP</th><th className="kanan">Kunjungan</th><th className="kanan">Total belanja</th><th>Terakhir datang</th><th /></tr>
          </thead>
          <tbody>
            {tampil.length === 0 && <tr><td colSpan={6} className="kosong kecil">Belum ada pelanggan</td></tr>}
            {tampil.map((p) => {
              const s = stat[p.id]
              return (
                <tr key={p.id} className="bisa-klik" onClick={() => setEdit(p)}>
                  <td>
                    <div className="sel-produk">
                      <div className="thumb bulat">{p.nama.slice(0, 1).toUpperCase()}</div>
                      <div><b>{p.nama}</b>{p.catatan && <small className="muted">{p.catatan}</small>}</div>
                    </div>
                  </td>
                  <td>{p.telepon ? <span className="ikon-teks"><Phone size={14} /> {p.telepon}</span> : '-'}</td>
                  <td className="kanan">{s?.jumlah ?? 0}x</td>
                  <td className="kanan"><b>{rupiah(s?.total ?? 0)}</b></td>
                  <td>{s?.terakhir ? tanggalJam(s.terakhir) : <span className="muted">Belum pernah</span>}</td>
                  <td className="kanan"><Pencil size={16} className="muted" /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {edit && <FormPelanggan awal={edit} onTutup={() => setEdit(null)} onSelesai={() => { setEdit(null); muat() }} />}
    </div>
  )
}

function FormPelanggan({ awal, onTutup, onSelesai }: { awal: Partial<TPelanggan>; onTutup: () => void; onSelesai: () => void }) {
  const { token } = useKaryawan()
  const baru = !awal.id
  const [f, setF] = useState(awal)
  const [hapus, setHapus] = useState(false)

  async function simpan() {
    if (!f.nama?.trim()) return toast('Nama wajib diisi', 'error')
    const { error } = await supabase.rpc('simpan_pelanggan', {
      p_token: token, p_id: awal.id ?? null, p_nama: f.nama.trim(), p_telepon: f.telepon ?? null, p_catatan: f.catatan ?? null,
    })
    if (error) return toast(pesanError(error), 'error')
    toast(baru ? 'Pelanggan ditambahkan' : 'Data pelanggan diperbarui')
    onSelesai()
  }
  async function hapusData() {
    const { error } = await supabase.rpc('hapus_pelanggan', { p_token: token, p_id: awal.id! })
    if (error) return toast(pesanError(error), 'error')
    toast('Pelanggan dihapus')
    onSelesai()
  }

  return (
    <>
      <Modal
        judul={baru ? 'Tambah Pelanggan' : 'Edit Pelanggan'}
        onTutup={onTutup}
        lebar={440}
        drawer
        aksi={
          <>
            {!baru && <button className="btn btn-outline merah kiri" onClick={() => setHapus(true)}><Trash2 size={16} /> Hapus</button>}
            <button className="btn btn-outline" onClick={onTutup}>Batal</button>
            <button className="btn btn-primary" onClick={simpan}>Simpan</button>
          </>
        }
      >
        <label className="field-label" style={{ marginTop: 0 }}>Nama</label>
        <input className="input" autoFocus value={f.nama ?? ''} onChange={(e) => setF({ ...f, nama: e.target.value })} />
        <label className="field-label">No. HP / WhatsApp</label>
        <input className="input" inputMode="tel" placeholder="08xxxxxxxxxx" value={f.telepon ?? ''} onChange={(e) => setF({ ...f, telepon: e.target.value })} />
        <label className="field-label">Catatan</label>
        <input className="input" placeholder="mis. suka tidak pedas" value={f.catatan ?? ''} onChange={(e) => setF({ ...f, catatan: e.target.value })} />
      </Modal>
      {hapus && (
        <Konfirmasi
          judul="Hapus pelanggan?"
          pesan={<>Data <b>{awal.nama}</b> akan dihapus. Transaksinya tetap tersimpan sebagai pelanggan umum.</>}
          labelYa="Hapus"
          bahaya
          onBatal={() => setHapus(false)}
          onYa={hapusData}
        />
      )}
    </>
  )
}
