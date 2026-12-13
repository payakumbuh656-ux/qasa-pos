import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle, ArrowDownToLine, ClipboardCheck, Download, Package, Pencil, Plus, Search, Trash, Wallet,
} from 'lucide-react'
import Modal, { Konfirmasi } from '../components/Modal'
import StatCard from '../components/StatCard'
import { useKaryawan } from '../context/useKaryawan'
import { supabase } from '../lib/supabase'
import { angka, isoTanggal, pesanError, rupiah, tanggalJam } from '../lib/format'
import { toast } from '../lib/toast'
import { unduhCsv, waktuCsv } from '../lib/csv'
import type { Bahan } from '../types'

type Aksi = 'masuk' | 'terbuang' | 'penyesuaian'
interface Log {
  id: number; tipe: string; jumlah: number; stok_akhir: number; keterangan: string | null; created_at: string
  bahan: { nama: string; satuan: string } | null; user: { nama: string } | null; karyawan_nama: string | null
}

const SATUAN = ['gram', 'kg', 'ml', 'liter', 'pcs', 'lembar', 'butir', 'bungkus', 'botol']

const status = (b: Bahan) =>
  Number(b.stok) <= 0 ? { label: 'Habis', warna: 'merah' } : Number(b.stok) <= Number(b.stok_min) ? { label: 'Menipis', warna: 'oranye' } : { label: 'Aman', warna: 'hijau' }

export default function Stok() {
  const { boleh } = useKaryawan()
  const admin = boleh('stok')
  const bolehOpname = boleh('opname')
  const [tab, setTab] = useState<'bahan' | 'riwayat'>('bahan')
  const [bahan, setBahan] = useState<Bahan[]>([])
  const [cari, setCari] = useState('')
  const [filter, setFilter] = useState<'semua' | 'menipis'>('semua')
  const [aksi, setAksi] = useState<{ bahan: Bahan; tipe: Aksi } | null>(null)
  const [form, setForm] = useState<Partial<Bahan> | null>(null)

  const [versi, setVersi] = useState(0)
  const muat = () => setVersi((v) => v + 1)

  useEffect(() => {
    let aktif = true
    supabase.from('bahan').select('*').eq('aktif', true).order('nama').then(({ data }) => {
      if (aktif) setBahan((data as Bahan[]) ?? [])
    })
    return () => { aktif = false }
  }, [versi])

  const tampil = useMemo(
    () =>
      bahan.filter(
        (b) =>
          b.nama.toLowerCase().includes(cari.toLowerCase()) &&
          (filter === 'semua' || Number(b.stok) <= Number(b.stok_min)),
      ),
    [bahan, cari, filter],
  )
  const menipis = bahan.filter((b) => Number(b.stok) <= Number(b.stok_min)).length
  const nilai = bahan.reduce((a, b) => a + Math.max(0, Number(b.stok)) * Number(b.harga_satuan), 0)

  async function exportCsv() {
    const tgl = isoTanggal(new Date())
    if (tab === 'bahan') {
      const ok = unduhCsv(`stok-bahan-qasa-${tgl}`, [
        { judul: 'Bahan', nilai: (b: Bahan) => b.nama },
        { judul: 'Satuan', nilai: (b: Bahan) => b.satuan },
        { judul: 'Stok', nilai: (b: Bahan) => Number(b.stok) },
        { judul: 'Batas menipis', nilai: (b: Bahan) => Number(b.stok_min) },
        { judul: 'Status', nilai: (b: Bahan) => status(b).label },
        { judul: 'Modal per satuan', nilai: (b: Bahan) => Number(b.harga_satuan) },
        { judul: 'Nilai persediaan', nilai: (b: Bahan) => Math.round(Number(b.stok) * Number(b.harga_satuan)) },
      ], tampil)
      if (!ok) return toast('Tidak ada bahan untuk diexport', 'info')
      return toast(`${tampil.length} bahan diexport`)
    }
    // riwayat: ambil lebih banyak dari yang tampil di layar (maks 5.000 catatan terbaru)
    const { data, error } = await supabase
      .from('bahan_log')
      .select('*, bahan:bahan(nama,satuan), user:profiles(nama)')
      .order('created_at', { ascending: false })
      .limit(5000)
    if (error) return toast(pesanError(error), 'error')
    const log = (data as Log[]) ?? []
    const ok = unduhCsv(`riwayat-stok-qasa-${tgl}`, [
      { judul: 'Waktu', nilai: (l: Log) => waktuCsv(l.created_at) },
      { judul: 'Bahan', nilai: (l: Log) => l.bahan?.nama },
      { judul: 'Jenis', nilai: (l: Log) => labelLog[l.tipe]?.teks ?? l.tipe },
      { judul: 'Jumlah', nilai: (l: Log) => Number(l.jumlah) },
      { judul: 'Satuan', nilai: (l: Log) => l.bahan?.satuan },
      { judul: 'Stok akhir', nilai: (l: Log) => Number(l.stok_akhir) },
      { judul: 'Keterangan', nilai: (l: Log) => l.keterangan },
      { judul: 'Oleh', nilai: (l: Log) => l.karyawan_nama ?? l.user?.nama },
    ], log)
    if (!ok) return toast('Belum ada riwayat stok', 'info')
    toast(`${log.length} catatan riwayat diexport`)
  }

  return (
    <div className="halaman">
      <div className="halaman-kepala">
        <div>
          <h1 className="judul">Stok Bahan Baku</h1>
          <p className="muted">Stok menu dihitung otomatis dari bahan baku sesuai resep.</p>
        </div>
        <div className="aksi-baris">
          <button className="btn btn-outline" onClick={exportCsv} title={tab === 'bahan' ? 'Export daftar bahan' : 'Export riwayat stok'}>
            <Download size={17} /> Export CSV
          </button>
          {admin && (
            <button className="btn btn-primary" onClick={() => setForm({ satuan: 'gram', stok: 0, stok_min: 0, harga_satuan: 0 })}>
              <Plus size={17} /> Tambah Bahan
            </button>
          )}
        </div>
      </div>

      <div className="stat-grid">
        <StatCard icon={Package} label="Jumlah bahan" nilai={bahan.length} />
        <StatCard icon={AlertTriangle} label="Menipis / habis" nilai={menipis} warna={menipis ? 'oranye' : 'hijau'} sub={menipis ? 'Segera belanja' : 'Semua aman'} />
        <StatCard icon={Wallet} label="Nilai persediaan" nilai={rupiah(nilai)} warna="ungu" />
      </div>

      <div className="toolbar">
        <div className="segmen">
          <button className={tab === 'bahan' ? 'aktif' : ''} onClick={() => setTab('bahan')}>Bahan Baku</button>
          <button className={tab === 'riwayat' ? 'aktif' : ''} onClick={() => setTab('riwayat')}>Riwayat Stok</button>
        </div>
        {tab === 'bahan' && (
          <>
            <div className="cari-input">
              <Search size={18} />
              <input placeholder="Cari bahan..." value={cari} onChange={(e) => setCari(e.target.value)} />
            </div>
            <div className="segmen">
              <button className={filter === 'semua' ? 'aktif' : ''} onClick={() => setFilter('semua')}>Semua</button>
              <button className={filter === 'menipis' ? 'aktif' : ''} onClick={() => setFilter('menipis')}>Perlu dibeli</button>
            </div>
          </>
        )}
      </div>

      {tab === 'bahan' ? (
        <div className="tabel-wrap">
          <table className="tabel">
            <thead>
              <tr>
                <th>Bahan</th><th className="kanan">Stok</th><th className="kanan">Min.</th>
                <th className="kanan">Modal / satuan</th><th>Status</th><th className="kanan">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {tampil.length === 0 && <tr><td colSpan={6} className="kosong kecil">Tidak ada bahan</td></tr>}
              {tampil.map((b) => {
                const st = status(b)
                return (
                  <tr key={b.id}>
                    <td><b>{b.nama}</b></td>
                    <td className="kanan"><b>{angka(b.stok)}</b> <span className="muted">{b.satuan}</span></td>
                    <td className="kanan muted">{angka(b.stok_min)}</td>
                    <td className="kanan">{rupiah(b.harga_satuan)}<span className="muted"> /{b.satuan}</span></td>
                    <td><span className={`badge ${st.warna}`}>{st.label}</span></td>
                    <td className="kanan">
                      <div className="aksi-baris">
                        <button className="btn btn-sm btn-soft" onClick={() => setAksi({ bahan: b, tipe: 'masuk' })}>
                          <ArrowDownToLine size={15} /> Masuk
                        </button>
                        <button className="icon-btn" title="Terbuang / rusak" onClick={() => setAksi({ bahan: b, tipe: 'terbuang' })}>
                          <Trash size={16} />
                        </button>
                        {bolehOpname && (
                          <button className="icon-btn" title="Stok opname" onClick={() => setAksi({ bahan: b, tipe: 'penyesuaian' })}>
                            <ClipboardCheck size={16} />
                          </button>
                        )}
                        {admin && (
                          <button className="icon-btn" title="Edit bahan" onClick={() => setForm(b)}><Pencil size={16} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Riwayat />
      )}

      {aksi && <ModalAksi {...aksi} onTutup={() => setAksi(null)} onSelesai={() => { setAksi(null); muat() }} />}
      {form && <FormBahan awal={form} onTutup={() => setForm(null)} onSelesai={() => { setForm(null); muat() }} />}
    </div>
  )
}

const judulAksi: Record<Aksi, string> = { masuk: 'Stok Masuk (Belanja)', terbuang: 'Bahan Terbuang / Rusak', penyesuaian: 'Stok Opname' }

function ModalAksi({ bahan, tipe, onTutup, onSelesai }: { bahan: Bahan; tipe: Aksi; onTutup: () => void; onSelesai: () => void }) {
  const { token } = useKaryawan()
  const [qty, setQty] = useState('')
  const [harga, setHarga] = useState('')
  const [ket, setKet] = useState('')
  const [proses, setProses] = useState(false)
  const n = Number(qty)
  const hasil = tipe === 'masuk' ? Number(bahan.stok) + n : tipe === 'terbuang' ? Number(bahan.stok) - n : n

  async function simpan() {
    setProses(true)
    const { error } = await supabase.rpc('ubah_stok_bahan', {
      p_token: token,
      p_bahan_id: bahan.id, p_tipe: tipe, p_qty: n, p_harga_total: Number(harga) || 0, p_keterangan: ket,
    })
    setProses(false)
    if (error) return toast(pesanError(error), 'error')
    toast(`Stok ${bahan.nama} diperbarui`)
    onSelesai()
  }

  return (
    <Modal
      judul={judulAksi[tipe]}
      onTutup={onTutup}
      aksi={
        <>
          <button className="btn btn-outline" onClick={onTutup}>Batal</button>
          <button className="btn btn-primary" disabled={qty === '' || proses || (tipe !== 'penyesuaian' && n <= 0)} onClick={simpan}>
            {proses ? 'Menyimpan...' : 'Simpan'}
          </button>
        </>
      }
    >
      <div className="info-bahan">
        <b>{bahan.nama}</b>
        <span>Stok sekarang: <b>{angka(bahan.stok)} {bahan.satuan}</b></span>
      </div>
      <label className="field-label">
        {tipe === 'masuk' ? 'Jumlah dibeli' : tipe === 'terbuang' ? 'Jumlah terbuang' : 'Stok hasil hitung fisik'} ({bahan.satuan})
      </label>
      <input className="input input-besar" type="number" min={0} step="any" autoFocus value={qty} onChange={(e) => setQty(e.target.value)} />
      {tipe === 'masuk' && (
        <>
          <label className="field-label">Total harga belanja (opsional)</label>
          <input className="input" type="number" min={0} placeholder="mis. 75000" value={harga} onChange={(e) => setHarga(e.target.value)} />
          {n > 0 && Number(harga) > 0 && (
            <p className="hint">≈ {rupiah(Number(harga) / n)} per {bahan.satuan}. Modal bahan dihitung ulang (rata-rata).</p>
          )}
        </>
      )}
      <label className="field-label">Keterangan</label>
      <input className="input" placeholder={tipe === 'masuk' ? 'mis. belanja pasar' : tipe === 'terbuang' ? 'mis. basi / jatuh' : 'mis. opname mingguan'} value={ket} onChange={(e) => setKet(e.target.value)} />
      {qty !== '' && (
        <div className={`hasil-stok ${hasil < 0 ? 'merah' : ''}`}>
          Stok setelah disimpan: <b>{angka(hasil)} {bahan.satuan}</b>
        </div>
      )}
    </Modal>
  )
}

function FormBahan({ awal, onTutup, onSelesai }: { awal: Partial<Bahan>; onTutup: () => void; onSelesai: () => void }) {
  const { token } = useKaryawan()
  const [f, setF] = useState(awal)
  const [proses, setProses] = useState(false)
  const [konfirm, setKonfirm] = useState(false)
  const baru = !awal.id
  const set = (k: keyof Bahan, v: string | number) => setF({ ...f, [k]: v })

  async function simpan() {
    if (!f.nama?.trim()) return toast('Nama bahan wajib diisi', 'error')
    setProses(true)
    const { error } = await supabase.rpc('simpan_bahan', {
      p_token: token, p_id: awal.id ?? null, p_nama: f.nama.trim(), p_satuan: f.satuan,
      p_stok_min: Number(f.stok_min) || 0, p_harga_satuan: Number(f.harga_satuan) || 0,
      p_stok_awal: baru ? Number(f.stok) || 0 : 0,
    })
    setProses(false)
    if (error) return toast(pesanError(error), 'error')
    toast(baru ? 'Bahan ditambahkan' : 'Bahan diperbarui')
    onSelesai()
  }

  async function hapus() {
    const { error } = await supabase.rpc('atur_bahan_aktif', { p_token: token, p_id: awal.id!, p_aktif: false })
    setKonfirm(false)
    if (error) return toast(pesanError(error), 'error')
    toast('Bahan dinonaktifkan')
    onSelesai()
  }

  return (
    <Modal
      judul={baru ? 'Tambah Bahan Baku' : 'Edit Bahan Baku'}
      onTutup={onTutup}
      lebar={460}
      drawer
      aksi={
        <>
          {!baru && <button className="btn btn-outline merah kiri" onClick={() => setKonfirm(true)}>Nonaktifkan</button>}
          <button className="btn btn-outline" onClick={onTutup}>Batal</button>
          <button className="btn btn-primary" disabled={proses} onClick={simpan}>{proses ? 'Menyimpan...' : 'Simpan'}</button>
        </>
      }
    >
      <label className="field-label">Nama bahan</label>
      <input className="input" autoFocus placeholder="mis. Beras" value={f.nama ?? ''} onChange={(e) => set('nama', e.target.value)} />
      <div className="form-2">
        <div>
          <label className="field-label">Satuan</label>
          <select className="input" value={f.satuan} onChange={(e) => set('satuan', e.target.value)}>
            {SATUAN.map((s) => <option key={s}>{s}</option>)}
            {f.satuan && !SATUAN.includes(f.satuan) && <option>{f.satuan}</option>}
          </select>
        </div>
        <div>
          <label className="field-label">Batas menipis</label>
          <input className="input" type="number" min={0} value={f.stok_min ?? 0} onChange={(e) => set('stok_min', e.target.value)} />
        </div>
      </div>
      <div className="form-2">
        {baru && (
          <div>
            <label className="field-label">Stok awal</label>
            <input className="input" type="number" min={0} value={f.stok ?? 0} onChange={(e) => set('stok', e.target.value)} />
          </div>
        )}
        <div>
          <label className="field-label">Modal per {f.satuan}</label>
          <input className="input" type="number" min={0} step="any" value={f.harga_satuan ?? 0} onChange={(e) => set('harga_satuan', e.target.value)} />
        </div>
      </div>
      {!baru && <p className="hint">Untuk mengubah jumlah stok gunakan tombol Masuk, Terbuang, atau Stok Opname supaya tercatat di riwayat.</p>}
      {konfirm && (
        <Konfirmasi
          judul="Nonaktifkan bahan?"
          pesan={<>Bahan <b>{awal.nama}</b> disembunyikan dari daftar. Bahan yang masih dipakai di resep menu aktif tidak bisa dinonaktifkan.</>}
          labelYa="Nonaktifkan"
          bahaya
          onBatal={() => setKonfirm(false)}
          onYa={hapus}
        />
      )}
    </Modal>
  )
}

const labelLog: Record<string, { teks: string; warna: string }> = {
  masuk: { teks: 'Masuk', warna: 'hijau' },
  penjualan: { teks: 'Terjual', warna: 'biru' },
  terbuang: { teks: 'Terbuang', warna: 'merah' },
  penyesuaian: { teks: 'Opname', warna: 'ungu' },
  batal: { teks: 'Batal trx', warna: 'oranye' },
}

function Riwayat() {
  const [log, setLog] = useState<Log[]>([])
  useEffect(() => {
    supabase
      .from('bahan_log')
      .select('*, bahan:bahan(nama,satuan), user:profiles(nama)')
      .order('created_at', { ascending: false })
      .limit(200)
      .then(({ data }) => setLog((data as Log[]) ?? []))
  }, [])

  return (
    <div className="tabel-wrap">
      <table className="tabel">
        <thead>
          <tr><th>Waktu</th><th>Bahan</th><th>Jenis</th><th className="kanan">Jumlah</th><th className="kanan">Stok akhir</th><th>Keterangan</th><th>Oleh</th></tr>
        </thead>
        <tbody>
          {log.length === 0 && <tr><td colSpan={7} className="kosong kecil">Belum ada riwayat</td></tr>}
          {log.map((l) => (
            <tr key={l.id}>
              <td>{tanggalJam(l.created_at)}</td>
              <td><b>{l.bahan?.nama}</b></td>
              <td><span className={`badge ${labelLog[l.tipe]?.warna}`}>{labelLog[l.tipe]?.teks}</span></td>
              <td className={`kanan ${Number(l.jumlah) < 0 ? 'merah' : 'hijau-teks'}`}>
                {Number(l.jumlah) > 0 ? '+' : ''}{angka(l.jumlah)} {l.bahan?.satuan}
              </td>
              <td className="kanan">{angka(l.stok_akhir)}</td>
              <td className="muted">{l.keterangan ?? '-'}</td>
              <td>{l.karyawan_nama ?? l.user?.nama ?? '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
