import { useState } from 'react'
import { LockKeyhole, Wallet } from 'lucide-react'
import Modal from './Modal'
import { supabase } from '../lib/supabase'
import { pesanError, rupiah, tanggalJam } from '../lib/format'
import { toast } from '../lib/toast'
import type { SesiKas } from '../types'

const MODAL_CEPAT = [0, 100000, 200000, 300000, 500000]

/** Tampil di panel kasir saat laci kas belum dibuka */
export function PanelBukaKas({ token, onBuka }: { token: string | null; onBuka: (k: SesiKas) => void }) {
  const [modal, setModal] = useState('')
  const [proses, setProses] = useState(false)

  async function buka() {
    setProses(true)
    const { data, error } = await supabase.rpc('buka_kas', { p_token: token, p_modal: Number(modal) || 0 })
    setProses(false)
    if (error) return toast(pesanError(error), 'error')
    toast('Kas dibuka. Selamat bertugas!')
    onBuka(data as SesiKas)
  }

  return (
    <div className="buka-kas">
      <div className="buka-kas-ikon"><Wallet size={26} /></div>
      <h3>Buka kas dulu</h3>
      <p className="muted">Hitung uang kembalian di laci, lalu catat sebagai modal awal. Di akhir shift sistem membandingkannya dengan uang di laci.</p>
      <label className="field-label">Modal awal di laci</label>
      <input
        className="input input-besar"
        type="number"
        min={0}
        autoFocus
        placeholder="0"
        value={modal}
        onChange={(e) => setModal(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && !proses && buka()}
      />
      <div className="chip-baris">
        {MODAL_CEPAT.map((n) => (
          <button key={n} className={`chip ${Number(modal) === n && modal !== '' ? 'aktif' : ''}`} onClick={() => setModal(String(n))}>
            {n === 0 ? 'Tanpa modal' : rupiah(n)}
          </button>
        ))}
      </div>
      <button className="btn btn-primary btn-block btn-lg" disabled={proses || modal === '' || Number(modal) < 0} onClick={buka}>
        {proses ? 'Membuka...' : 'Buka Kas & Mulai Jualan'}
      </button>
    </div>
  )
}

/** Tutup laci: bandingkan uang fisik dengan catatan sistem */
export function ModalTutupKas({
  kas, token, onTutup, onSelesai,
}: { kas: SesiKas; token: string | null; onTutup: () => void; onSelesai: (k: SesiKas) => void }) {
  const [fisik, setFisik] = useState('')
  const [catatan, setCatatan] = useState('')
  const [proses, setProses] = useState(false)
  const selisih = fisik === '' ? 0 : Number(fisik) - kas.kas_seharusnya
  const butuhCatatan = fisik !== '' && selisih !== 0

  async function tutup() {
    if (butuhCatatan && !catatan.trim()) return toast('Ada selisih kas. Tulis catatan penyebabnya.', 'error')
    setProses(true)
    const { data, error } = await supabase.rpc('tutup_kas', { p_token: token, p_kas_fisik: Number(fisik), p_catatan: catatan })
    setProses(false)
    if (error) return toast(pesanError(error), 'error')
    const k = data as SesiKas
    toast(k.selisih === 0 ? 'Kas ditutup. Uang di laci pas.' : `Kas ditutup dengan selisih ${rupiah(k.selisih ?? 0)}`, k.selisih === 0 ? 'sukses' : 'info')
    onSelesai(k)
  }

  return (
    <Modal
      judul="Tutup Kas"
      onTutup={onTutup}
      lebar={480}
      aksi={
        <>
          <button className="btn btn-outline" onClick={onTutup}>Batal</button>
          <button className="btn btn-primary" disabled={proses || fisik === '' || (butuhCatatan && !catatan.trim())} onClick={tutup}>
            <LockKeyhole size={16} /> {proses ? 'Menutup...' : 'Tutup Kas'}
          </button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>
        Dibuka {tanggalJam(kas.dibuka_at)} oleh <b>{kas.dibuka_oleh}</b> · {kas.jumlah_transaksi} transaksi
      </p>
      <div className="ringkas-kas">
        <div className="baris"><span>Modal awal</span><b>{rupiah(kas.modal_awal)}</b></div>
        <div className="baris"><span>Penjualan tunai</span><b className="hijau-teks">+ {rupiah(kas.penjualan_tunai)}</b></div>
        <div className="baris"><span>Pengembalian (transaksi batal)</span><b className="merah">− {rupiah(kas.pengembalian_tunai)}</b></div>
        <div className="baris total"><span>Uang seharusnya di laci</span><b>{rupiah(kas.kas_seharusnya)}</b></div>
        <div className="baris kecil"><span>Non-tunai (QRIS, kartu, lainnya)</span><span>{rupiah(kas.non_tunai)}</span></div>
      </div>
      <label className="field-label">Uang di laci (hitung fisik)</label>
      <input className="input input-besar" type="number" min={0} autoFocus placeholder="0" value={fisik} onChange={(e) => setFisik(e.target.value)} />
      {fisik !== '' && (
        <div className={`kembalian ${selisih < 0 ? 'kurang' : selisih > 0 ? 'lebih' : ''}`}>
          <span>{selisih === 0 ? 'Pas, tidak ada selisih' : selisih < 0 ? 'Kurang' : 'Lebih'}</span>
          {selisih !== 0 && <b>{rupiah(Math.abs(selisih))}</b>}
        </div>
      )}
      {butuhCatatan && (
        <>
          <label className="field-label">Catatan selisih (wajib)</label>
          <input className="input" placeholder="mis. salah kembalian ke pelanggan" value={catatan} onChange={(e) => setCatatan(e.target.value)} />
        </>
      )}
    </Modal>
  )
}
