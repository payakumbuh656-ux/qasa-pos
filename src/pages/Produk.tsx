import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Pencil, Plus, Search, Tags, Trash2, X } from 'lucide-react'
import KategoriIcon from '../components/KategoriIcon'
import { useKaryawan } from '../context/useKaryawan'
import Modal, { Konfirmasi } from '../components/Modal'
import { supabase } from '../lib/supabase'
import { angka, pesanError, rupiah } from '../lib/format'
import { toast } from '../lib/toast'
import type { Bahan, Kategori, Produk as TProduk } from '../types'

export default function Produk() {
  const [produk, setProduk] = useState<TProduk[]>([])
  const [kategori, setKategori] = useState<Kategori[]>([])
  const [bahan, setBahan] = useState<Bahan[]>([])
  const [cari, setCari] = useState('')
  const [kat, setKat] = useState<number | 'semua'>('semua')
  const [edit, setEdit] = useState<Partial<TProduk> | null>(null)
  const [kelolaKat, setKelolaKat] = useState(false)

  const [versi, setVersi] = useState(0)
  const muat = () => setVersi((v) => v + 1)

  useEffect(() => {
    let aktif = true
    Promise.all([
      supabase.from('produk_stok').select('*').order('nama'),
      supabase.from('kategori').select('*').order('urutan'),
      supabase.from('bahan').select('*').eq('aktif', true).order('nama'),
    ]).then(([p, k, b]) => {
      if (!aktif) return
      setProduk((p.data as TProduk[]) ?? [])
      setKategori((k.data as Kategori[]) ?? [])
      setBahan((b.data as Bahan[]) ?? [])
    })
    return () => { aktif = false }
  }, [versi])

  const tampil = useMemo(
    () => produk.filter((p) => p.nama.toLowerCase().includes(cari.toLowerCase()) && (kat === 'semua' || p.kategori_id === kat)),
    [produk, cari, kat],
  )
  const namaKat = (id: number | null) => kategori.find((k) => k.id === id)

  return (
    <div className="halaman">
      <div className="halaman-kepala">
        <div>
          <h1 className="judul">Produk / Menu</h1>
          <p className="muted">Atur menu, harga jual, foto, dan resep bahan bakunya.</p>
        </div>
        <div className="aksi-baris">
          <button className="btn btn-outline" onClick={() => setKelolaKat(true)}><Tags size={17} /> Kategori</button>
          <button className="btn btn-primary" onClick={() => setEdit({ aktif: true, harga: 0, kategori_id: kategori[0]?.id ?? null })}>
            <Plus size={17} /> Tambah Menu
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div className="cari-input">
          <Search size={18} />
          <input placeholder="Cari menu..." value={cari} onChange={(e) => setCari(e.target.value)} />
        </div>
        <div className="segmen">
          <button className={kat === 'semua' ? 'aktif' : ''} onClick={() => setKat('semua')}>Semua</button>
          {kategori.map((k) => (
            <button key={k.id} className={kat === k.id ? 'aktif' : ''} onClick={() => setKat(k.id)}>{k.nama}</button>
          ))}
        </div>
      </div>

      <div className="tabel-wrap">
        <table className="tabel">
          <thead>
            <tr>
              <th>Menu</th><th>Kategori</th><th className="kanan">Harga jual</th><th className="kanan">HPP</th>
              <th className="kanan">Margin</th><th className="kanan">Stok (porsi)</th><th>Status</th><th />
            </tr>
          </thead>
          <tbody>
            {tampil.length === 0 && <tr><td colSpan={8} className="kosong kecil">Belum ada menu</td></tr>}
            {tampil.map((p) => {
              const k = namaKat(p.kategori_id)
              const margin = p.harga ? Math.round(((p.harga - p.hpp) / p.harga) * 100) : 0
              return (
                <tr key={p.id} className="bisa-klik" onClick={() => setEdit(p)}>
                  <td>
                    <div className="sel-produk">
                      <div className={`thumb k-${k?.ikon ?? 'lain'}`}>
                        {p.gambar_url ? <img src={p.gambar_url} alt="" /> : <KategoriIcon nama={k?.ikon} size={18} />}
                      </div>
                      <div><b>{p.nama}</b><small className="muted">{p.sku ?? '-'}</small></div>
                    </div>
                  </td>
                  <td>{k?.nama ?? '-'}</td>
                  <td className="kanan"><b>{rupiah(p.harga)}</b></td>
                  <td className="kanan">{p.jumlah_bahan ? rupiah(p.hpp) : <span className="muted">Belum ada resep</span>}</td>
                  <td className="kanan">
                    {p.jumlah_bahan ? <span className={`badge ${margin >= 50 ? 'hijau' : margin >= 25 ? 'oranye' : 'merah'}`}>{margin}%</span> : '-'}
                  </td>
                  <td className="kanan">{p.porsi === null ? '-' : <b className={p.porsi <= 5 ? 'oranye' : ''}>{p.porsi}</b>}</td>
                  <td><span className={`badge ${p.aktif ? 'hijau' : 'abu'}`}>{p.aktif ? 'Dijual' : 'Disembunyikan'}</span></td>
                  <td className="kanan"><Pencil size={16} className="muted" /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {edit && (
        <FormProduk awal={edit} kategori={kategori} bahan={bahan} onTutup={() => setEdit(null)} onSelesai={() => { setEdit(null); muat() }} />
      )}
      {kelolaKat && <KelolaKategori kategori={kategori} onTutup={() => { setKelolaKat(false); muat() }} />}
    </div>
  )
}

interface BarisResep { bahan_id: number | ''; qty: string }

function FormProduk({
  awal, kategori, bahan, onTutup, onSelesai,
}: { awal: Partial<TProduk>; kategori: Kategori[]; bahan: Bahan[]; onTutup: () => void; onSelesai: () => void }) {
  const { token } = useKaryawan()
  const baru = !awal.id
  const [f, setF] = useState(awal)
  // menu baru langsung mulai dengan satu baris resep kosong; menu lama dimuat dari database
  const [resep, setResep] = useState<BarisResep[]>(() => (awal.id ? [] : [{ bahan_id: '', qty: '' }]))
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(awal.gambar_url ?? null)
  const [proses, setProses] = useState(false)
  const [hapus, setHapus] = useState(false)
  const inputFile = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!awal.id) return
    let aktif = true
    supabase.from('resep').select('bahan_id, qty').eq('produk_id', awal.id).then(({ data }) => {
      if (aktif) setResep((data ?? []).map((r) => ({ bahan_id: r.bahan_id, qty: String(Number(r.qty)) })))
    })
    return () => { aktif = false }
  }, [awal.id])

  const cariBahan = (id: number | '') => bahan.find((b) => b.id === id)
  const hpp = resep.reduce((a, r) => a + (Number(r.qty) || 0) * Number(cariBahan(r.bahan_id)?.harga_satuan ?? 0), 0)
  const harga = Number(f.harga) || 0
  const margin = harga ? Math.round(((harga - hpp) / harga) * 100) : 0

  function pilihFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const fl = e.target.files?.[0]
    if (!fl) return
    if (fl.size > 2 * 1024 * 1024) return toast('Ukuran foto maksimal 2 MB', 'error')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(fl.type)) return toast('Format foto harus JPG, PNG, atau WEBP', 'error')
    setFile(fl)
    setPreview(URL.createObjectURL(fl))
  }

  async function simpan() {
    if (!f.nama?.trim()) return toast('Nama menu wajib diisi', 'error')
    if (harga <= 0) return toast('Harga jual wajib diisi', 'error')
    const barisValid = resep.filter((r) => r.bahan_id !== '' && Number(r.qty) > 0)
    const ids = barisValid.map((r) => r.bahan_id)
    if (new Set(ids).size !== ids.length) return toast('Ada bahan yang dipilih dua kali di resep', 'error')

    setProses(true)
    try {
      let gambar_url = f.gambar_url ?? null
      if (file) {
        const path = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.]/g, '_')}`
        const up = await supabase.storage.from('produk').upload(path, file, { upsert: true })
        if (up.error) throw up.error
        gambar_url = supabase.storage.from('produk').getPublicUrl(path).data.publicUrl
      }
      // menu + resep disimpan sekaligus di database (semua atau tidak sama sekali)
      const { error } = await supabase.rpc('simpan_produk', {
        p_token: token, p_id: awal.id ?? null, p_nama: f.nama.trim(), p_harga: harga,
        p_kategori_id: f.kategori_id || null, p_sku: f.sku?.trim() || null, p_aktif: f.aktif ?? true,
        p_gambar_url: gambar_url, p_resep: barisValid.map((r) => ({ bahan_id: r.bahan_id, qty: Number(r.qty) })),
      })
      if (error) throw error
      toast(baru ? 'Menu ditambahkan' : 'Menu diperbarui')
      onSelesai()
    } catch (e) {
      toast(pesanError(e), 'error')
    } finally {
      setProses(false)
    }
  }

  async function hapusProduk() {
    const { error } = await supabase.rpc('hapus_produk', { p_token: token, p_id: awal.id! })
    if (error) return toast(pesanError(error), 'error')
    toast('Menu dihapus')
    onSelesai()
  }

  const ubahResep = (i: number, k: keyof BarisResep, v: string) =>
    setResep(resep.map((r, j) => (j === i ? { ...r, [k]: k === 'bahan_id' ? (v ? Number(v) : '') : v } : r)))

  return (
    <>
      <Modal
        judul={baru ? 'Tambah Menu' : `Edit ${awal.nama}`}
        onTutup={onTutup}
        lebar={760}
        drawer
        aksi={
          <>
            {!baru && <button className="btn btn-outline merah kiri" onClick={() => setHapus(true)}><Trash2 size={16} /> Hapus</button>}
            <button className="btn btn-outline" onClick={onTutup}>Batal</button>
            <button className="btn btn-primary" disabled={proses} onClick={simpan}>{proses ? 'Menyimpan...' : 'Simpan Menu'}</button>
          </>
        }
      >
        <div className="form-produk">
          <div>
            <button className="foto-upload" onClick={() => inputFile.current?.click()}>
              {preview ? <img src={preview} alt="" /> : <><ImagePlus size={28} /><span>Upload foto</span><small>JPG/PNG, maks 2 MB</small></>}
            </button>
            <input ref={inputFile} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pilihFoto} />
            {preview && <button className="link kecil" onClick={() => { setPreview(null); setFile(null); setF({ ...f, gambar_url: null }) }}>Hapus foto</button>}
          </div>
          <div>
            <label className="field-label" style={{ marginTop: 0 }}>Nama menu</label>
            <input className="input" autoFocus placeholder="mis. Nasi Goreng Spesial" value={f.nama ?? ''} onChange={(e) => setF({ ...f, nama: e.target.value })} />
            <div className="form-2">
              <div>
                <label className="field-label">Kategori</label>
                <select className="input" value={f.kategori_id ?? ''} onChange={(e) => setF({ ...f, kategori_id: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Tanpa kategori</option>
                  {kategori.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label">Harga jual</label>
                <input className="input" type="number" min={0} value={f.harga || ''} placeholder="0" onChange={(e) => setF({ ...f, harga: Number(e.target.value) })} />
              </div>
            </div>
            <div className="form-2">
              <div>
                <label className="field-label">SKU / kode (opsional)</label>
                <input className="input" placeholder="mis. MKN-004" value={f.sku ?? ''} onChange={(e) => setF({ ...f, sku: e.target.value })} />
              </div>
              <div>
                <label className="field-label">Tampil di kasir</label>
                <button className={`toggle besar ${f.aktif ? 'on' : ''}`} onClick={() => setF({ ...f, aktif: !f.aktif })}><i /></button>
              </div>
            </div>
          </div>
        </div>

        <div className="resep-kotak">
          <div className="resep-kepala">
            <div>
              <b>Resep per 1 porsi</b>
              <small className="muted">Bahan ini otomatis berkurang setiap menu terjual.</small>
            </div>
            <button className="btn btn-sm btn-soft" onClick={() => setResep([...resep, { bahan_id: '', qty: '' }])}><Plus size={15} /> Bahan</button>
          </div>
          {resep.map((r, i) => {
            const b = cariBahan(r.bahan_id)
            return (
              <div key={i} className="resep-baris">
                <select className="input" value={r.bahan_id} onChange={(e) => ubahResep(i, 'bahan_id', e.target.value)}>
                  <option value="">Pilih bahan...</option>
                  {bahan.map((x) => <option key={x.id} value={x.id}>{x.nama}</option>)}
                </select>
                <div className="input-satuan">
                  <input className="input" type="number" min={0} step="any" placeholder="0" value={r.qty} onChange={(e) => ubahResep(i, 'qty', e.target.value)} />
                  <span>{b?.satuan ?? ''}</span>
                </div>
                <span className="resep-biaya">{b ? rupiah((Number(r.qty) || 0) * Number(b.harga_satuan)) : '-'}</span>
                <button className="icon-btn" onClick={() => setResep(resep.filter((_, j) => j !== i))}><X size={16} /></button>
              </div>
            )
          })}
          {resep.length === 0 && <p className="hint">Tanpa resep, stok menu ini tidak dilacak.</p>}
          <div className="resep-ringkas">
            <span>HPP / modal: <b>{rupiah(hpp)}</b></span>
            <span>Laba per porsi: <b>{rupiah(harga - hpp)}</b></span>
            <span className={`badge ${margin >= 50 ? 'hijau' : margin >= 25 ? 'oranye' : 'merah'}`}>Margin {angka(margin, 0)}%</span>
          </div>
        </div>
      </Modal>
      {hapus && (
        <Konfirmasi
          judul="Hapus menu?"
          pesan={<>Menu <b>{awal.nama}</b> akan dihapus. Riwayat transaksinya tetap aman.</>}
          labelYa="Hapus"
          bahaya
          onBatal={() => setHapus(false)}
          onYa={hapusProduk}
        />
      )}
    </>
  )
}

const IKON = [
  { id: 'utensils', label: 'Makanan' }, { id: 'cup-soda', label: 'Minuman' },
  { id: 'cookie', label: 'Snack' }, { id: 'package', label: 'Lainnya' },
]

function KelolaKategori({ kategori, onTutup }: { kategori: Kategori[]; onTutup: () => void }) {
  const { token } = useKaryawan()
  const [list, setList] = useState(kategori)
  const [nama, setNama] = useState('')
  const [ikon, setIkon] = useState('utensils')
  const [akanHapus, setAkanHapus] = useState<Kategori | null>(null)

  async function muat() {
    const { data } = await supabase.from('kategori').select('*').order('urutan')
    setList(data ?? [])
  }
  async function tambah() {
    if (!nama.trim()) return
    const { error } = await supabase.rpc('simpan_kategori', { p_token: token, p_id: null, p_nama: nama.trim(), p_ikon: ikon })
    if (error) return toast(pesanError(error), 'error')
    setNama('')
    muat()
  }
  async function ubah(k: Kategori, isi: Partial<Kategori>) {
    const { error } = await supabase.rpc('simpan_kategori', { p_token: token, p_id: k.id, p_nama: isi.nama ?? k.nama, p_ikon: isi.ikon ?? k.ikon })
    if (error) return toast(pesanError(error), 'error')
    muat()
  }
  async function hapus(k: Kategori) {
    const { error } = await supabase.rpc('hapus_kategori', { p_token: token, p_id: k.id })
    if (error) return toast(pesanError(error), 'error')
    toast(`Kategori ${k.nama} dihapus`)
    muat()
  }

  return (
    <Modal judul="Kategori Menu" onTutup={onTutup} aksi={<button className="btn btn-primary" onClick={onTutup}>Selesai</button>}>
      <p className="hint" style={{ marginTop: 0 }}>3 kategori pertama tampil sebagai tombol di kasir, sisanya masuk "Lainnya".</p>
      {list.map((k) => (
        <div key={k.id} className="kategori-baris">
          <KategoriIcon nama={k.ikon} size={18} />
          <input className="input input-kecil" defaultValue={k.nama} onBlur={(e) => e.target.value.trim() && e.target.value !== k.nama && ubah(k, { nama: e.target.value.trim() })} />
          <select className="input input-kecil" value={k.ikon} onChange={(e) => ubah(k, { ikon: e.target.value })}>
            {IKON.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
          </select>
          <button className="icon-btn" onClick={() => setAkanHapus(k)}><Trash2 size={16} /></button>
        </div>
      ))}
      <div className="kategori-baris baru">
        <Plus size={18} />
        <input className="input input-kecil" placeholder="Kategori baru" value={nama} onChange={(e) => setNama(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && tambah()} />
        <select className="input input-kecil" value={ikon} onChange={(e) => setIkon(e.target.value)}>
          {IKON.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
        </select>
        <button className="btn btn-sm btn-soft" onClick={tambah}>Tambah</button>
      </div>
      {akanHapus && (
        <Konfirmasi
          judul="Hapus kategori?"
          pesan={<>Kategori <b>{akanHapus.nama}</b> dihapus. Menu di dalamnya tetap ada, menjadi tanpa kategori.</>}
          labelYa="Hapus"
          bahaya
          onBatal={() => setAkanHapus(null)}
          onYa={() => { hapus(akanHapus); setAkanHapus(null) }}
        />
      )}
    </Modal>
  )
}
