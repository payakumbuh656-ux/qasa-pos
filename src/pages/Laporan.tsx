import { useEffect, useState } from 'react'
import { Download, Percent, ReceiptText, TrendingUp, Wallet } from 'lucide-react'
import StatCard from '../components/StatCard'
import { useKaryawan } from '../context/useKaryawan'
import { supabase } from '../lib/supabase'
import { isoTanggal, labelMetode, labelTipe, pesanError, rupiah, tanggalJam } from '../lib/format'
import { unduhCsv, waktuCsv } from '../lib/csv'
import { toast } from '../lib/toast'
import type { SesiKas } from '../types'

interface DataLaporan {
  penjualan: number; pajak: number; diskon: number; hpp: number; jumlah: number; batal: number
  harian: { tanggal: string; total: number; jumlah: number }[]
  terlaris: { nama: string; qty: number; total: number }[]
  metode: { metode: string; jumlah: number; total: number }[]
  karyawan: { nama: string; jumlah: number; total: number }[]
}

const geser = (hari: number) => { const d = new Date(); d.setDate(d.getDate() + hari); return isoTanggal(d) }
const PRESET = [
  { id: 'hari', label: 'Hari ini', dari: () => geser(0) },
  { id: '7', label: '7 hari', dari: () => geser(-6) },
  { id: '30', label: '30 hari', dari: () => geser(-29) },
  { id: 'bulan', label: 'Bulan ini', dari: () => { const d = new Date(); return isoTanggal(new Date(d.getFullYear(), d.getMonth(), 1)) } },
]

/** Relasi many-to-one dari Supabase datang sebagai objek; tanpa tipe hasil generate, TS mengiranya array */
const namaRelasi = (r: unknown): string | undefined =>
  (Array.isArray(r) ? r[0] : (r as { nama?: string } | null))?.nama

export default function Laporan() {
  const { token } = useKaryawan()
  const [preset, setPreset] = useState('7')
  const [dari, setDari] = useState(geser(-6))
  const [sampai, setSampai] = useState(geser(0))
  const [d, setD] = useState<DataLaporan | null>(null)
  const [kas, setKas] = useState<SesiKas[]>([])

  useEffect(() => {
    if (!dari || !sampai || dari > sampai) return
    supabase.rpc('laporan', { p_token: token, p_dari: dari, p_sampai: sampai }).then(({ data, error }) => {
      if (error) return toast(pesanError(error), 'error')
      setD(data as DataLaporan)
    })
    supabase.rpc('riwayat_kas', { p_token: token, p_dari: dari, p_sampai: sampai }).then(({ data, error }) => {
      if (error) return toast(pesanError(error), 'error')
      setKas((data as SesiKas[]) ?? [])
    })
  }, [dari, sampai, token])

  function pilihPreset(id: string) {
    const p = PRESET.find((x) => x.id === id)!
    setPreset(id)
    setDari(p.dari())
    setSampai(geser(0))
  }

  async function exportCsv() {
    const { data } = await supabase
      .from('transaksi')
      .select('tanggal,no_transaksi,created_at,karyawan_nama,tipe_pesanan,meja,subtotal,diskon,pajak,total,hpp,metode_bayar,status,dibatalkan_oleh,alasan_batal,kasir:profiles(nama)')
      .gte('tanggal', dari)
      .lte('tanggal', sampai)
      .order('created_at')
    type R = NonNullable<typeof data>[number]
    const ok = unduhCsv(`laporan-qasa-${dari}_${sampai}`, [
      { judul: 'Tanggal', nilai: (t: R) => t.tanggal },
      { judul: 'Waktu', nilai: (t: R) => waktuCsv(t.created_at) },
      { judul: 'No. Transaksi', nilai: (t: R) => t.no_transaksi },
      { judul: 'Status', nilai: (t: R) => (t.status === 'batal' ? 'Batal' : 'Selesai') },
      { judul: 'Dilayani oleh', nilai: (t: R) => t.karyawan_nama ?? namaRelasi(t.kasir) },
      { judul: 'Tipe', nilai: (t: R) => labelTipe[t.tipe_pesanan] ?? t.tipe_pesanan },
      { judul: 'Meja', nilai: (t: R) => t.meja },
      { judul: 'Subtotal', nilai: (t: R) => t.subtotal },
      { judul: 'Diskon', nilai: (t: R) => t.diskon },
      { judul: 'Pajak', nilai: (t: R) => t.pajak },
      { judul: 'Total', nilai: (t: R) => t.total },
      { judul: 'Modal (HPP)', nilai: (t: R) => t.hpp },
      { judul: 'Laba kotor', nilai: (t: R) => (t.status === 'batal' ? 0 : t.subtotal - t.diskon - t.hpp) },
      { judul: 'Metode bayar', nilai: (t: R) => labelMetode[t.metode_bayar] ?? t.metode_bayar },
      { judul: 'Dibatalkan oleh', nilai: (t: R) => t.dibatalkan_oleh },
      { judul: 'Alasan batal', nilai: (t: R) => t.alasan_batal },
    ], data ?? [])
    if (!ok) return toast('Tidak ada transaksi untuk diexport', 'info')
    toast(`${data!.length} transaksi diexport`)
  }

  const laba = (d?.penjualan ?? 0) - (d?.hpp ?? 0)
  const maks = Math.max(1, ...(d?.harian ?? []).map((h) => h.total))
  const totalMetode = (d?.metode ?? []).reduce((a, m) => a + m.total, 0) || 1

  return (
    <div className="halaman">
      <div className="halaman-kepala">
        <div>
          <h1 className="judul">Laporan</h1>
          <p className="muted">Ringkasan penjualan, laba kotor, dan menu terlaris.</p>
        </div>
        <button className="btn btn-outline" onClick={exportCsv}><Download size={17} /> Export CSV</button>
      </div>

      <div className="toolbar">
        <div className="segmen">
          {PRESET.map((p) => (
            <button key={p.id} className={preset === p.id ? 'aktif' : ''} onClick={() => pilihPreset(p.id)}>{p.label}</button>
          ))}
        </div>
        <input type="date" className="input input-tanggal" value={dari} max={sampai} onChange={(e) => { setPreset(''); setDari(e.target.value) }} />
        <span className="muted">s/d</span>
        <input type="date" className="input input-tanggal" value={sampai} min={dari} onChange={(e) => { setPreset(''); setSampai(e.target.value) }} />
      </div>

      <div className="stat-grid empat">
        <StatCard icon={Wallet} label="Penjualan bersih" nilai={rupiah(d?.penjualan ?? 0)} sub={`Diskon ${rupiah(d?.diskon ?? 0)} · Pajak ${rupiah(d?.pajak ?? 0)}`} />
        <StatCard icon={TrendingUp} label="Laba kotor" nilai={rupiah(laba)} sub={`Modal bahan ${rupiah(d?.hpp ?? 0)}`} warna="hijau" />
        <StatCard icon={ReceiptText} label="Transaksi" nilai={d?.jumlah ?? 0} sub={`${d?.batal ?? 0} dibatalkan`} warna="ungu" />
        <StatCard icon={Percent} label="Rata-rata / transaksi" nilai={rupiah(d?.jumlah ? (d.penjualan / d.jumlah) : 0)} warna="oranye" />
      </div>

      <div className="laporan-grid">
        <div className="panel-kartu lebar">
          <h3>Penjualan harian</h3>
          <div className="grafik">
            {(d?.harian ?? []).map((h) => (
              <div key={h.tanggal} className="grafik-kolom" title={`${h.tanggal}: ${rupiah(h.total)} (${h.jumlah} trx)`}>
                <span className="grafik-nilai">{h.total ? `${Math.round(h.total / 1000)}rb` : ''}</span>
                <i style={{ height: `${(h.total / maks) * 100}%` }} />
                <small>{new Date(h.tanggal + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })}</small>
              </div>
            ))}
          </div>
        </div>

        <div className="panel-kartu">
          <h3>Menu terlaris</h3>
          {(d?.terlaris ?? []).length === 0 && <div className="kosong kecil">Belum ada penjualan</div>}
          {(d?.terlaris ?? []).map((t, i) => (
            <div key={t.nama} className="peringkat">
              <span className={`nomor n${i + 1}`}>{i + 1}</span>
              <div><b>{t.nama}</b><small className="muted">{t.qty} porsi</small></div>
              <b>{rupiah(t.total)}</b>
            </div>
          ))}
        </div>

        <div className="panel-kartu">
          <h3>Penjualan per karyawan</h3>
          {(d?.karyawan ?? []).length === 0 && <div className="kosong kecil">Belum ada data</div>}
          {(d?.karyawan ?? []).map((k) => (
            <div key={k.nama} className="bar-metode">
              <div className="bar-label"><span>{k.nama} <small className="muted">({k.jumlah} trx)</small></span><b>{rupiah(k.total)}</b></div>
              <div className="bar-track"><i style={{ width: `${(k.total / Math.max(1, ...(d?.karyawan ?? []).map((x) => x.total))) * 100}%` }} /></div>
            </div>
          ))}
        </div>

        <div className="panel-kartu">
          <h3>Metode pembayaran</h3>
          {(d?.metode ?? []).length === 0 && <div className="kosong kecil">Belum ada data</div>}
          {(d?.metode ?? []).map((m) => (
            <div key={m.metode} className="bar-metode">
              <div className="bar-label"><span>{labelMetode[m.metode]} <small className="muted">({m.jumlah}x)</small></span><b>{rupiah(m.total)}</b></div>
              <div className="bar-track"><i style={{ width: `${(m.total / totalMetode) * 100}%` }} /></div>
            </div>
          ))}
        </div>

        <div className="panel-kartu lebar">
          <h3>Riwayat kas (buka &amp; tutup laci)</h3>
          <div className="tabel-wrap datar">
            <table className="tabel">
              <thead>
                <tr>
                  <th>Dibuka</th><th>Ditutup</th><th className="kanan">Modal</th><th className="kanan">Tunai bersih</th>
                  <th className="kanan">Seharusnya</th><th className="kanan">Di laci</th><th className="kanan">Selisih</th><th>Catatan</th>
                </tr>
              </thead>
              <tbody>
                {kas.length === 0 && <tr><td colSpan={8} className="kosong kecil">Belum ada sesi kas di rentang ini</td></tr>}
                {kas.map((k) => (
                  <tr key={k.id}>
                    <td>{tanggalJam(k.dibuka_at)}<small className="muted blok">{k.dibuka_oleh}</small></td>
                    <td>{k.ditutup_at ? <>{tanggalJam(k.ditutup_at)}<small className="muted blok">{k.ditutup_oleh}</small></> : <span className="badge biru">Masih dibuka</span>}</td>
                    <td className="kanan">{rupiah(k.modal_awal)}</td>
                    <td className="kanan">{rupiah(k.penjualan_tunai - k.pengembalian_tunai)}</td>
                    <td className="kanan"><b>{rupiah(k.kas_seharusnya)}</b></td>
                    <td className="kanan">{k.kas_fisik === null ? '–' : rupiah(k.kas_fisik)}</td>
                    <td className="kanan">
                      {k.selisih === null ? '–' : k.selisih === 0
                        ? <span className="badge hijau">Pas</span>
                        : <span className={`badge ${k.selisih < 0 ? 'merah' : 'oranye'}`}>{k.selisih > 0 ? '+' : '−'}{rupiah(Math.abs(k.selisih))}</span>}
                    </td>
                    <td className="muted">{k.catatan ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
