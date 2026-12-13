import { useEffect, useMemo, useState } from 'react'
import { Ban, Download, Printer, ReceiptText, Search, Wallet, XCircle } from 'lucide-react'
import Modal from '../components/Modal'
import StatCard from '../components/StatCard'
import Struk from '../components/Struk'
import { useKaryawan } from '../context/useKaryawan'
import { supabase } from '../lib/supabase'
import { isoTanggal, labelMetode, labelTipe, pesanError, rupiah, tanggalJam } from '../lib/format'
import { toast } from '../lib/toast'
import { unduhCsv, waktuCsv } from '../lib/csv'
import type { Pengaturan, Transaksi as Trx, TransaksiDetail } from '../types'

type Baris = Trx & { kasir: { nama: string } | null; pelanggan: { nama: string } | null }

const TANPA_DATA: Baris[] = []

/** Kolom file CSV transaksi (mengikuti filter yang sedang tampil) */
const KOLOM_CSV = [
  { judul: 'Tanggal', nilai: (t: Baris) => t.tanggal },
  { judul: 'Waktu', nilai: (t: Baris) => waktuCsv(t.created_at) },
  { judul: 'No. Transaksi', nilai: (t: Baris) => t.no_transaksi },
  { judul: 'Status', nilai: (t: Baris) => (t.status === 'batal' ? 'Batal' : 'Selesai') },
  { judul: 'Dilayani oleh', nilai: (t: Baris) => t.karyawan_nama ?? t.kasir?.nama },
  { judul: 'Pelanggan', nilai: (t: Baris) => t.pelanggan?.nama ?? 'Umum' },
  { judul: 'Tipe', nilai: (t: Baris) => labelTipe[t.tipe_pesanan] ?? t.tipe_pesanan },
  { judul: 'Meja', nilai: (t: Baris) => t.meja },
  { judul: 'Subtotal', nilai: (t: Baris) => t.subtotal },
  { judul: 'Diskon', nilai: (t: Baris) => t.diskon },
  { judul: 'Pajak', nilai: (t: Baris) => t.pajak },
  { judul: 'Total', nilai: (t: Baris) => t.total },
  { judul: 'Modal (HPP)', nilai: (t: Baris) => t.hpp },
  { judul: 'Metode bayar', nilai: (t: Baris) => labelMetode[t.metode_bayar] ?? t.metode_bayar },
  { judul: 'Dibayar', nilai: (t: Baris) => t.bayar },
  { judul: 'Kembalian', nilai: (t: Baris) => t.kembalian },
  { judul: 'Catatan', nilai: (t: Baris) => t.catatan },
  { judul: 'Dibatalkan oleh', nilai: (t: Baris) => t.dibatalkan_oleh },
  { judul: 'Alasan batal', nilai: (t: Baris) => t.alasan_batal },
]

export default function Transaksi() {
  const { boleh, token } = useKaryawan()
  const [dari, setDari] = useState(() => isoTanggal(new Date()))
  const [sampai, setSampai] = useState(dari)
  const [cari, setCari] = useState('')
  const [status, setStatus] = useState<'semua' | 'selesai' | 'batal'>('semua')
  const [pilih, setPilih] = useState<Baris | null>(null)
  const [versi, setVersi] = useState(0)
  const muat = () => setVersi((v) => v + 1)
  const kunci = `${dari}|${sampai}|${versi}`
  const [hasil, setHasil] = useState<{ kunci: string; data: Baris[] } | null>(null)
  const loading = hasil?.kunci !== kunci
  const data = hasil?.data ?? TANPA_DATA

  useEffect(() => {
    let aktif = true
    // kolom "tanggal" = tanggal WIB yang sama dengan penomoran #0001, tidak tergantung jam laptop
    supabase
      .from('transaksi')
      .select('*, kasir:profiles(nama), pelanggan:pelanggan(nama)')
      .gte('tanggal', dari)
      .lte('tanggal', sampai)
      .order('created_at', { ascending: false })
      .then(({ data }) => { if (aktif) setHasil({ kunci, data: (data as Baris[]) ?? [] }) })
    return () => { aktif = false }
  }, [dari, sampai, kunci])

  const tampil = useMemo(() => {
    const q = cari.toLowerCase()
    return data.filter(
      (t) =>
        (status === 'semua' || t.status === status) &&
        (!q || t.no_transaksi.toLowerCase().includes(q) || t.pelanggan?.nama.toLowerCase().includes(q) || t.meja?.toLowerCase().includes(q)),
    )
  }, [data, cari, status])

  function exportCsv() {
    const nama = `transaksi-qasa-${dari === sampai ? dari : `${dari}_${sampai}`}${status === 'semua' ? '' : '-' + status}`
    if (!unduhCsv(nama, KOLOM_CSV, tampil)) return toast('Tidak ada transaksi untuk diexport', 'info')
    toast(`${tampil.length} transaksi diexport`)
  }

  const selesai = data.filter((t) => t.status === 'selesai')
  const omzet = selesai.reduce((a, t) => a + t.total, 0)

  return (
    <div className="halaman">
      <div className="halaman-kepala">
        <div>
          <h1 className="judul">Transaksi</h1>
          <p className="muted">Riwayat penjualan, cetak ulang struk, dan pembatalan.</p>
        </div>
        <button className="btn btn-outline" onClick={exportCsv} disabled={loading}><Download size={17} /> Export CSV</button>
      </div>

      <div className="stat-grid">
        <StatCard icon={ReceiptText} label="Transaksi selesai" nilai={selesai.length} />
        <StatCard icon={Wallet} label="Total penjualan" nilai={rupiah(omzet)} warna="hijau" />
        <StatCard icon={XCircle} label="Dibatalkan" nilai={data.length - selesai.length} warna="merah" />
      </div>

      <div className="toolbar">
        <div className="cari-input">
          <Search size={18} />
          <input placeholder="Cari no. transaksi, pelanggan, atau meja..." value={cari} onChange={(e) => setCari(e.target.value)} />
        </div>
        <input type="date" className="input input-tanggal" value={dari} max={sampai} onChange={(e) => setDari(e.target.value)} />
        <span className="muted">s/d</span>
        <input type="date" className="input input-tanggal" value={sampai} min={dari} onChange={(e) => setSampai(e.target.value)} />
        <div className="segmen">
          {(['semua', 'selesai', 'batal'] as const).map((s) => (
            <button key={s} className={status === s ? 'aktif' : ''} onClick={() => setStatus(s)}>
              {s === 'semua' ? 'Semua' : s === 'selesai' ? 'Selesai' : 'Batal'}
            </button>
          ))}
        </div>
      </div>

      <div className="tabel-wrap">
        <table className="tabel">
          <thead>
            <tr>
              <th>No. Transaksi</th><th>Waktu</th><th>Pesanan</th><th>Pelanggan</th><th>Dilayani oleh</th>
              <th>Metode</th><th className="kanan">Total</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} className="kosong kecil">Memuat...</td></tr>}
            {!loading && tampil.length === 0 && <tr><td colSpan={8} className="kosong kecil">Belum ada transaksi di rentang ini</td></tr>}
            {tampil.map((t) => (
              <tr key={t.id} className="bisa-klik" onClick={() => setPilih(t)}>
                <td><b>{t.no_transaksi}</b></td>
                <td>{tanggalJam(t.created_at)}</td>
                <td>{labelTipe[t.tipe_pesanan]}{t.meja ? ` · Meja ${t.meja}` : ''}</td>
                <td>{t.pelanggan?.nama ?? <span className="muted">Umum</span>}</td>
                <td>{t.karyawan_nama ?? t.kasir?.nama}</td>
                <td>{labelMetode[t.metode_bayar]}</td>
                <td className="kanan"><b>{rupiah(t.total)}</b></td>
                <td><span className={`badge ${t.status === 'selesai' ? 'hijau' : 'merah'}`}>{t.status === 'selesai' ? 'Selesai' : 'Batal'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pilih && (
        <DetailTransaksi
          trx={pilih}
          admin={boleh('batal')}
          token={token}
          onTutup={() => setPilih(null)}
          onBatal={() => { setPilih(null); muat() }}
        />
      )}
    </div>
  )
}

function DetailTransaksi({ trx, admin, token, onTutup, onBatal }: { trx: Baris; admin: boolean; token: string | null; onTutup: () => void; onBatal: () => void }) {
  const [items, setItems] = useState<TransaksiDetail[]>([])
  const [pengaturan, setPengaturan] = useState<Pengaturan | null>(null)
  const [modeBatal, setModeBatal] = useState(false)
  const [alasan, setAlasan] = useState('')
  const [proses, setProses] = useState(false)

  useEffect(() => {
    supabase.from('transaksi_detail').select('*').eq('transaksi_id', trx.id).then(({ data }) => setItems(data ?? []))
    supabase.from('pengaturan').select('*').eq('id', 1).single().then(({ data }) => setPengaturan(data))
  }, [trx.id])

  async function batalkan() {
    setProses(true)
    const { error } = await supabase.rpc('batalkan_transaksi', { p_token: token, p_id: trx.id, p_alasan: alasan })
    setProses(false)
    if (error) return toast(pesanError(error), 'error')
    toast(`${trx.no_transaksi} dibatalkan, bahan baku dikembalikan`)
    onBatal()
  }

  return (
    <Modal
      judul={`Detail ${trx.no_transaksi}`}
      onTutup={onTutup}
      lebar={440}
      drawer
      aksi={
        modeBatal ? (
          <>
            <button className="btn btn-outline" onClick={() => setModeBatal(false)}>Kembali</button>
            <button className="btn btn-bahaya" disabled={!alasan.trim() || proses} onClick={batalkan}>
              {proses ? 'Memproses...' : 'Ya, batalkan'}
            </button>
          </>
        ) : (
          <>
            {admin && trx.status === 'selesai' && (
              <button className="btn btn-outline merah" onClick={() => setModeBatal(true)}><Ban size={16} /> Batalkan</button>
            )}
            <button className="btn btn-primary" onClick={() => window.print()}><Printer size={16} /> Cetak Ulang</button>
          </>
        )
      }
    >
      {modeBatal ? (
        <div className="form-grid">
          <div className="alert error" style={{ marginTop: 0 }}>
            Transaksi akan ditandai <b>batal</b> dan bahan baku yang terpakai dikembalikan ke stok.
          </div>
          <label className="field-label">Alasan pembatalan</label>
          <input className="input" autoFocus placeholder="mis. salah input pesanan" value={alasan} onChange={(e) => setAlasan(e.target.value)} />
        </div>
      ) : (
        <>
          {trx.status === 'batal' && (
            <div className="alert error" style={{ marginTop: 0, marginBottom: 12 }}>
              Dibatalkan{trx.dibatalkan_oleh ? ` oleh ${trx.dibatalkan_oleh}` : ''}: {trx.alasan_batal}
            </div>
          )}
          {pengaturan && (
            <div className="struk-tengah-wrap">
              <Struk trx={trx} items={items} pengaturan={pengaturan} kasir={trx.karyawan_nama ?? trx.kasir?.nama} pelanggan={trx.pelanggan?.nama} />
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
