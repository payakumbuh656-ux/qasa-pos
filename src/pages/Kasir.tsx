import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Banknote, CheckCircle2, ClipboardList, CreditCard, LayoutGrid, LockKeyhole, Minus, MoreHorizontal, PauseCircle, Percent,
  Plus, Printer, QrCode, ReceiptText, ScanBarcode, Search, ShoppingBag, StickyNote, Trash2, UserRound, Utensils, X,
} from 'lucide-react'
import { ModalTutupKas, PanelBukaKas } from '../components/KasLaci'
import KategoriIcon from '../components/KategoriIcon'
import Modal from '../components/Modal'
import Struk from '../components/Struk'
import { useKaryawan } from '../context/useKaryawan'
import { supabase } from '../lib/supabase'
import { jam, kunciBaru, pesanError, rupiah } from '../lib/format'
import { toast } from '../lib/toast'
import type {
  ItemKeranjang, Kategori, MetodeBayar, Pelanggan, Pengaturan, PesananTertahan, Produk, SesiKas, TipePesanan, Transaksi,
  TransaksiDetail,
} from '../types'

/** Open bill disimpan di perangkat kasir ini (localStorage) */
const KUNCI_TERTAHAN = 'qasa_pesanan_tertahan'
function bacaTertahan(): PesananTertahan[] {
  try { return JSON.parse(localStorage.getItem(KUNCI_TERTAHAN) ?? '[]') as PesananTertahan[] } catch { return [] }
}
function tulisTertahan(list: PesananTertahan[]) {
  try { localStorage.setItem(KUNCI_TERTAHAN, JSON.stringify(list)) } catch { /* penyimpanan penuh/diblokir */ }
}

/** true bila fokus sedang di kolom ketik — pintasan huruf/angka tidak boleh mengganggu */
const sedangMengetik = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

const PINTASAN: [string, string][] = [
  ['F2', 'Cari'], ['+ / −', 'Jumlah'], ['Del', 'Hapus'], ['F4', 'Tahan'], ['F6', 'Tertahan'],
  ['F8', 'Diskon'], ['F9', 'Pelanggan'], ['F12', 'Bayar'],
]

const metodeList: { id: MetodeBayar; label: string; icon: typeof Banknote }[] = [
  { id: 'tunai', label: 'Tunai', icon: Banknote },
  { id: 'kartu', label: 'Kartu', icon: CreditCard },
  { id: 'qris', label: 'QRIS', icon: QrCode },
  { id: 'lainnya', label: 'Lainnya', icon: MoreHorizontal },
]

function nomorBerikut(jumlahHariIni: number) {
  return `#${String(jumlahHariIni + 1).padStart(4, '0')}`
}

const ambilKas = (token: string | null) => supabase.rpc('kas_aktif', { p_token: token })

/** Tanggal hari ini menurut WIB (sama dengan cara database menomori transaksi) */
const hariIniWib = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)

export default function Kasir() {
  const { karyawan, token, boleh } = useKaryawan()
  const [pelangganList, setPelangganList] = useState<Pelanggan[]>([])
  const [pelangganId, setPelangganId] = useState<number | null>(null)
  const [tipe, setTipe] = useState<TipePesanan>('dine_in')
  const [meja, setMeja] = useState('')
  const [produk, setProduk] = useState<Produk[]>([])
  const [kategori, setKategori] = useState<Kategori[]>([])
  const [pengaturan, setPengaturan] = useState<Pengaturan | null>(null)
  const [loading, setLoading] = useState(true)
  const [cari, setCari] = useState('')
  const [katAktif, setKatAktif] = useState<number | 'semua' | 'lainnya'>('semua')
  const [keranjang, setKeranjang] = useState<ItemKeranjang[]>([])
  const [diskon, setDiskon] = useState(0)
  const [editDiskon, setEditDiskon] = useState(false)
  const [pakaiPajak, setPakaiPajak] = useState(false)
  const [metode, setMetode] = useState<MetodeBayar>('tunai')
  const [noTrx, setNoTrx] = useState('')
  const [modalBayar, setModalBayar] = useState(false)
  const [struk, setStruk] = useState<{ trx: Transaksi; items: TransaksiDetail[]; pelanggan: string | null } | null>(null)
  const [kas, setKas] = useState<SesiKas | null | undefined>(undefined) // undefined = sedang dimuat
  const [tutupKas, setTutupKas] = useState(false)
  const [tertahan, setTertahan] = useState<PesananTertahan[]>(bacaTertahan)
  const [modalTertahan, setModalTertahan] = useState(false)
  const [terakhirId, setTerakhirId] = useState<number | null>(null) // item yang terakhir disentuh (target +/−/Del)
  const [sentuh, setSentuh] = useState(0) // naik tiap item disentuh → memicu scroll + kilat
  const [editCatatan, setEditCatatan] = useState<number | null>(null)
  const cariRef = useRef<HTMLInputElement>(null)
  const pelangganRef = useRef<HTMLSelectElement>(null)
  const itemRefs = useRef(new Map<number, HTMLDivElement>())

  function simpanTertahan(list: PesananTertahan[]) {
    setTertahan(list)
    tulisTertahan(list)
  }

  const pajakDiatur = useRef(false) // PPN default dari pengaturan hanya dipasang sekali
  const [versiData, setVersiData] = useState(0)
  const muatData = () => setVersiData((v) => v + 1)

  /** Dipanggil dengan await saat butuh ringkasan kas terbaru (mis. sebelum tutup kas) */
  async function muatKas() {
    const { data, error } = await ambilKas(token)
    if (error) return toast(pesanError(error), 'error')
    setKas((data as SesiKas | null) ?? null)
  }

  useEffect(() => {
    let aktif = true
    ambilKas(token).then(({ data, error }) => {
      if (!aktif) return
      if (error) return toast(pesanError(error), 'error')
      setKas((data as SesiKas | null) ?? null)
    })
    return () => { aktif = false }
  }, [token])

  useEffect(() => {
    let aktif = true
    Promise.all([
      supabase.from('produk_stok').select('*').eq('aktif', true).order('nama'),
      supabase.from('kategori').select('*').order('urutan'),
      supabase.from('pengaturan').select('*').eq('id', 1).single(),
      supabase.from('transaksi').select('id', { count: 'exact', head: true }).eq('tanggal', hariIniWib()),
      supabase.from('pelanggan').select('*').order('nama'),
    ]).then(([p, k, s, t, pl]) => {
      if (!aktif) return
      setPelangganList((pl.data as Pelanggan[]) ?? [])
      setProduk((p.data as Produk[]) ?? [])
      setKategori((k.data as Kategori[]) ?? [])
      if (s.data) {
        setPengaturan(s.data as Pengaturan)
        if (!pajakDiatur.current) {
          pajakDiatur.current = true
          setPakaiPajak((s.data as Pengaturan).pajak_aktif)
        }
      }
      setNoTrx(nomorBerikut(t.count ?? 0))
      setLoading(false)
    })
    return () => { aktif = false }
  }, [versiData])

  const katIds = useMemo(() => kategori.slice(0, 3).map((k) => k.id), [kategori])

  const produkTampil = useMemo(() => {
    const q = cari.toLowerCase().trim()
    return produk.filter((p) => {
      if (katAktif === 'lainnya' && p.kategori_id && katIds.includes(p.kategori_id)) return false
      if (typeof katAktif === 'number' && p.kategori_id !== katAktif) return false
      if (!q) return true
      return [p.nama, p.sku].some((v) => v?.toLowerCase().includes(q))
    })
  }, [produk, cari, katAktif, katIds])

  const ikonKategori = (id: number | null) => kategori.find((k) => k.id === id)?.ikon

  const batas = (p: Produk) => (p.porsi === null ? Infinity : p.porsi)

  function tambah(p: Produk) {
    if (kas === null) return toast('Buka kas dulu sebelum berjualan', 'info')
    if (batas(p) <= 0) return toast(`${p.nama} habis — bahan baku tidak cukup`, 'error')
    setKeranjang((prev) => {
      const ada = prev.find((i) => i.produk.id === p.id)
      if (ada) {
        if (ada.qty >= batas(p)) {
          toast(`Bahan ${p.nama} hanya cukup untuk ${batas(p)} porsi`, 'info')
          return prev
        }
        return prev.map((i) => (i.produk.id === p.id ? { ...i, qty: i.qty + 1 } : i))
      }
      return [...prev, { produk: p, qty: 1 }]
    })
    tandai(p.id)
  }

  function tandai(id: number | null) {
    setTerakhirId(id)
    setSentuh((n) => n + 1)
  }

  function ubahQty(id: number, delta: number) {
    const item = keranjang.find((i) => i.produk.id === id)
    if (item && delta > 0 && item.qty >= batas(item.produk)) {
      toast(`Bahan ${item.produk.nama} hanya cukup untuk ${batas(item.produk)} porsi`, 'info')
    }
    const sisa = keranjang.filter((i) => i.produk.id !== id || i.qty + delta > 0)
    setKeranjang((prev) =>
      prev
        .map((i) => (i.produk.id === id ? { ...i, qty: Math.min(i.qty + delta, batas(i.produk)) } : i))
        .filter((i) => i.qty > 0),
    )
    // item terhapus → target pindah ke item paling bawah
    tandai(sisa.some((i) => i.produk.id === id) ? id : (sisa[sisa.length - 1]?.produk.id ?? null))
  }

  function ubahCatatan(id: number, catatan: string) {
    setKeranjang((prev) => prev.map((i) => (i.produk.id === id ? { ...i, catatan } : i)))
  }

  // item yang baru disentuh: gulir ke tampilan + kilat biru sebentar
  useEffect(() => {
    if (terakhirId === null) return
    const el = itemRefs.current.get(terakhirId)
    if (!el) return
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    const kilat = getComputedStyle(document.documentElement).getPropertyValue('--kilat').trim() || '#dbeafe'
    el.animate?.([{ backgroundColor: kilat }, { backgroundColor: 'transparent' }], { duration: 700, easing: 'ease-out' })
  }, [sentuh, terakhirId])

  // Enter di kolom cari: kalau SKU/barcode cocok persis, langsung masuk keranjang (untuk scanner)
  function enterCari() {
    const q = cari.trim().toLowerCase()
    const cocok = produk.find((p) => p.sku?.toLowerCase() === q)
    if (cocok) {
      tambah(cocok)
      setCari('')
    } else if (produkTampil.length === 1) {
      tambah(produkTampil[0])
      setCari('')
    }
  }

  const jumlahItem = keranjang.reduce((a, i) => a + i.qty, 0)
  const subtotal = keranjang.reduce((a, i) => a + i.produk.harga * i.qty, 0)
  const diskonValid = Math.min(diskon, subtotal)
  const pajak = pakaiPajak && pengaturan ? Math.round(((subtotal - diskonValid) * pengaturan.pajak_persen) / 100) : 0
  const total = subtotal - diskonValid + pajak

  function kosongkan() {
    setKeranjang([])
    setDiskon(0)
    setEditDiskon(false)
    setEditCatatan(null)
    setMeja('')
    setPelangganId(null)
    setTipe('dine_in')
    setMetode('tunai')
    setTerakhirId(null)
  }

  const namaPelanggan = pelangganList.find((x) => x.id === pelangganId)?.nama ?? null

  // ---------- Open bill: tahan pesanan & lanjutkan nanti ----------
  function tahanPesanan() {
    if (!keranjang.length) return toast('Keranjang masih kosong', 'info')
    const label =
      (tipe === 'dine_in' && meja.trim() ? `Meja ${meja.trim()}` : null) ??
      namaPelanggan ??
      (tipe === 'take_away' ? `Take away ${jam(new Date().toISOString())}` : `Pesanan ${jam(new Date().toISOString())}`)
    const baru: PesananTertahan = {
      id: kunciBaru(),
      label,
      waktu: new Date().toISOString(),
      items: keranjang.map((i) => ({ produk_id: i.produk.id, qty: i.qty, catatan: i.catatan })),
      diskon,
      tipe,
      meja,
      pelangganId,
    }
    simpanTertahan([...tertahan, baru])
    kosongkan()
    toast(`${label} ditahan — buka lagi lewat "Tertahan" (F6)`)
    cariRef.current?.focus()
  }

  function lanjutkanPesanan(p: PesananTertahan) {
    if (keranjang.length) return toast('Tahan atau kosongkan keranjang yang sekarang dulu', 'info')
    const items: ItemKeranjang[] = []
    let hilang = 0
    for (const it of p.items) {
      const pr = produk.find((x) => x.id === it.produk_id)
      if (!pr) { hilang++; continue }
      const qty = Math.min(it.qty, batas(pr))
      if (qty < it.qty) hilang++
      if (qty > 0) items.push({ produk: pr, qty, catatan: it.catatan })
    }
    setKeranjang(items)
    setDiskon(p.diskon)
    setTipe(p.tipe)
    setMeja(p.meja)
    setPelangganId(p.pelangganId)
    simpanTertahan(tertahan.filter((x) => x.id !== p.id))
    setModalTertahan(false)
    tandai(items[items.length - 1]?.produk.id ?? null)
    if (hilang) toast('Sebagian menu sudah tidak dijual / bahannya kurang — cek lagi pesanannya', 'info')
  }

  // ---------- Pintasan keyboard ala kasir ----------
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (modalBayar || struk || tutupKas || !kas) return
      if (modalTertahan) {
        if (e.key === 'F6') { e.preventDefault(); setModalTertahan(false) }
        return
      }
      const ketik = sedangMengetik(e.target)
      switch (e.key) {
        case 'F2':
          e.preventDefault(); cariRef.current?.focus(); cariRef.current?.select(); return
        case 'F4':
          e.preventDefault(); tahanPesanan(); return
        case 'F6':
          e.preventDefault(); setModalTertahan(true); return
        case 'F8':
          e.preventDefault()
          if (boleh('diskon') && keranjang.length) setEditDiskon(true)
          return
        case 'F9':
          e.preventDefault(); pelangganRef.current?.focus(); return
        case 'F12':
          e.preventDefault()
          if (keranjang.length) setModalBayar(true)
          return
      }
      if (ketik || terakhirId === null) return
      if (e.key === '+' || e.key === '=') { e.preventDefault(); ubahQty(terakhirId, 1) }
      else if (e.key === '-') { e.preventDefault(); ubahQty(terakhirId, -1) }
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        const it = keranjang.find((i) => i.produk.id === terakhirId)
        if (it) ubahQty(terakhirId, -it.qty)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  async function selesaiBayar(trx: Transaksi) {
    setStruk({
      trx,
      pelanggan: namaPelanggan,
      items: keranjang.map((i) => ({
        nama_produk: i.produk.nama, harga: i.produk.harga, qty: i.qty, subtotal: i.produk.harga * i.qty,
        catatan: i.catatan?.trim() || null,
      })),
    })
    setModalBayar(false)
    kosongkan()
    setPakaiPajak(pengaturan?.pajak_aktif ?? false)
    setMetode('tunai')
    setTipe('dine_in')
    muatData()
    muatKas()
  }

  return (
    <div className="kasir">
      <section className="kasir-produk">
        <h1 className="judul">Kasir (POS)</h1>
        <p className="muted">Buat transaksi penjualan dengan cepat dan mudah.</p>

        <div className="cari-baris">
          <div className="cari-input">
            <Search size={18} />
            <input
              ref={cariRef}
              placeholder="Cari produk (nama, SKU, atau barcode)..."
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && enterCari()}
            />
            {cari && <button onClick={() => setCari('')}><X size={16} /></button>}
          </div>
          <button className="icon-btn kotak" title="Scan barcode" onClick={() => cariRef.current?.focus()}>
            <ScanBarcode size={20} />
          </button>
        </div>

        <div className="chip-baris">
          <button className={`chip ${katAktif === 'semua' ? 'aktif' : ''}`} onClick={() => setKatAktif('semua')}>
            <LayoutGrid size={16} /> Semua
          </button>
          {kategori.slice(0, 3).map((k) => (
            <button key={k.id} className={`chip ${katAktif === k.id ? 'aktif' : ''}`} onClick={() => setKatAktif(k.id)}>
              <KategoriIcon nama={k.ikon} size={16} /> {k.nama}
            </button>
          ))}
          <button className={`chip ${katAktif === 'lainnya' ? 'aktif' : ''}`} onClick={() => setKatAktif('lainnya')}>
            <MoreHorizontal size={16} /> Lainnya
          </button>
        </div>

        {loading ? (
          <div className="kosong">Memuat produk...</div>
        ) : produkTampil.length === 0 ? (
          <div className="kosong">Produk tidak ditemukan</div>
        ) : (
          <div className="grid-produk">
            {produkTampil.map((p) => (
              <button key={p.id} className={`kartu-produk ${batas(p) <= 0 ? 'habis' : ''}`} onClick={() => tambah(p)}>
                <div className={`kartu-gambar k-${ikonKategori(p.kategori_id) ?? "lain"}`}>
                  {p.gambar_url ? (
                    <img src={p.gambar_url} alt={p.nama} />
                  ) : (
                    <KategoriIcon nama={ikonKategori(p.kategori_id)} size={36} strokeWidth={1.6} />
                  )}
                </div>
                <div className="kartu-nama">{p.nama}</div>
                <div className="kartu-harga">{rupiah(p.harga)}</div>
                <div className="kartu-bawah">
                  <span className={p.porsi !== null && p.porsi <= 5 ? 'stok-tipis' : ''} title="Porsi yang bisa dibuat dari bahan baku">
                    {p.porsi === null ? 'Stok: –' : p.porsi <= 0 ? 'Habis' : `Stok: ${p.porsi}`}
                  </span>
                  <span className="kartu-plus"><Plus size={16} /></span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <aside className="kasir-panel">
        {kas === undefined ? (
          <div className="kosong">Memeriksa kas...</div>
        ) : kas === null ? (
          <PanelBukaKas token={token} onBuka={setKas} />
        ) : (<>
        <div className="panel-kepala">
          <div>
            <h2><ReceiptText size={20} /> Transaksi</h2>
            <small className="muted">No. Transaksi: {noTrx}</small>
          </div>
          <div className="kepala-aksi">
            <button
              className={`btn btn-outline btn-sm ${tertahan.length ? 'ada-tertahan' : ''}`}
              onClick={() => setModalTertahan(true)}
              title="Pesanan yang ditahan (F6)"
            >
              <ClipboardList size={15} /> Tertahan{tertahan.length ? <span className="lencana">{tertahan.length}</span> : null}
            </button>
            <button className="btn btn-outline btn-sm" onClick={tahanPesanan} disabled={!keranjang.length} title="Tahan pesanan, lanjutkan nanti (F4)">
              <PauseCircle size={15} /> Tahan
            </button>
            <button className="icon-btn kecil" onClick={kosongkan} disabled={!keranjang.length} title="Kosongkan keranjang">
              <Trash2 size={16} />
            </button>
          </div>
        </div>
        <div className="kas-bar">
          <span><i /> Kas dibuka {jam(kas.dibuka_at)} · {kas.dibuka_oleh}</span>
          <button title="Hitung uang di laci & tutup kas di akhir shift" onClick={async () => { await muatKas(); setTutupKas(true) }}>
            <LockKeyhole size={13} /> Tutup kas
          </button>
        </div>

        <div className="panel-opsi">
          <div className="segmen">
            <button className={tipe === 'dine_in' ? 'aktif' : ''} onClick={() => setTipe('dine_in')}>
              <Utensils size={15} /> Dine In
            </button>
            <button className={tipe === 'take_away' ? 'aktif' : ''} onClick={() => setTipe('take_away')}>
              <ShoppingBag size={15} /> Take Away
            </button>
          </div>
          {tipe === 'dine_in' && (
            <input className="input input-kecil meja" placeholder="Meja" value={meja} onChange={(e) => setMeja(e.target.value)} />
          )}
          <label className="pilih-pelanggan">
            <UserRound size={15} />
            <select ref={pelangganRef} value={pelangganId ?? ''} onChange={(e) => setPelangganId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Pelanggan umum</option>
              {pelangganList.map((pl) => <option key={pl.id} value={pl.id}>{pl.nama}</option>)}
            </select>
          </label>
        </div>

        <div className="panel-item">
          {keranjang.length === 0 && <div className="kosong kecil">Belum ada item. Klik produk untuk menambahkan.</div>}
          {keranjang.map(({ produk: p, qty, catatan }) => (
            <div
              key={p.id}
              ref={(el) => { if (el) itemRefs.current.set(p.id, el); else itemRefs.current.delete(p.id) }}
              className={`item-baris ${terakhirId === p.id ? 'terpilih' : ''}`}
              onClick={() => setTerakhirId(p.id)}
            >
              <div className="item-thumb">
                {p.gambar_url ? <img src={p.gambar_url} alt="" /> : <KategoriIcon nama={ikonKategori(p.kategori_id)} size={20} />}
              </div>
              <div className="item-info">
                <b>{p.nama}</b>
                <small>{rupiah(p.harga)}</small>
                {editCatatan === p.id ? (
                  <input
                    className="input-catatan"
                    autoFocus
                    maxLength={120}
                    placeholder="mis. kurang gula, pedas lv 3"
                    value={catatan ?? ''}
                    onChange={(e) => ubahCatatan(p.id, e.target.value)}
                    onBlur={() => setEditCatatan(null)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.currentTarget.blur(); cariRef.current?.focus() } }}
                  />
                ) : (
                  <button className={`item-catatan ${catatan?.trim() ? 'isi' : ''}`} onClick={(e) => { e.stopPropagation(); setEditCatatan(p.id) }}>
                    <StickyNote size={11} /> {catatan?.trim() || 'Catatan'}
                  </button>
                )}
              </div>
              <div className="stepper">
                <button onClick={(e) => { e.stopPropagation(); ubahQty(p.id, -1) }}><Minus size={14} /></button>
                <span>{qty}</span>
                <button onClick={(e) => { e.stopPropagation(); ubahQty(p.id, 1) }} disabled={qty >= batas(p)}><Plus size={14} /></button>
              </div>
              <b className="item-sub">{rupiah(p.harga * qty)}</b>
              <button className="item-hapus" onClick={(e) => { e.stopPropagation(); ubahQty(p.id, -qty) }}><X size={15} /></button>
            </div>
          ))}
        </div>

        <div className="panel-ringkas">
          <div className="baris"><span>Subtotal ({jumlahItem} item)</span><b>{rupiah(subtotal)}</b></div>
          <div className="baris">
            <span>
              Diskon{' '}
              {!boleh('diskon') ? null : editDiskon ? (
                <input
                  className="input-mini"
                  type="number"
                  min={0}
                  autoFocus
                  value={diskon || ''}
                  placeholder="0"
                  onChange={(e) => setDiskon(Math.max(0, Number(e.target.value)))}
                  onBlur={() => setEditDiskon(false)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.currentTarget.blur(); cariRef.current?.focus() } }}
                />
              ) : (
                <button className="tag-diskon" onClick={() => setEditDiskon(true)}>
                  <Percent size={12} /> {diskon ? 'Ubah diskon' : 'Tambah diskon'}
                </button>
              )}
            </span>
            <b className="merah">- {rupiah(diskonValid)}</b>
          </div>
          <div className="baris">
            <span>
              Pajak (PPN {pengaturan?.pajak_persen ?? 11}%)
              <button className={`toggle ${pakaiPajak ? 'on' : ''}`} onClick={() => setPakaiPajak(!pakaiPajak)} aria-label="Pajak">
                <i />
              </button>
            </span>
            <b>{rupiah(pajak)}</b>
          </div>
          <div className="total-box">
            <span>Total Bayar</span>
            <b>{rupiah(total)}</b>
          </div>
          <button className="btn btn-primary btn-block btn-lg" disabled={!keranjang.length} onClick={() => setModalBayar(true)}>
            <CreditCard size={18} /> Bayar (F12)
          </button>
          <div className="metode-baris">
            {metodeList.map(({ id, label, icon: Icon }) => (
              <button key={id} className={`metode ${metode === id ? 'aktif' : ''}`} onClick={() => setMetode(id)}>
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>
          <div className="pintasan" aria-label="Pintasan keyboard">
            {PINTASAN.map(([k, l]) => <span key={k}><kbd>{k}</kbd>{l}</span>)}
          </div>
        </div>
        </>)}
      </aside>

      {modalTertahan && (
        <Modal judul={<><ClipboardList size={19} /> Pesanan tertahan</>} onTutup={() => setModalTertahan(false)} lebar={480}>
          {tertahan.length === 0 ? (
            <div className="kosong kecil">Belum ada pesanan yang ditahan. Tekan <kbd>F4</kbd> untuk menahan pesanan.</div>
          ) : (
            <div className="daftar-tertahan">
              {tertahan.map((t) => {
                const totalT = t.items.reduce((a, it) => a + (produk.find((x) => x.id === it.produk_id)?.harga ?? 0) * it.qty, 0)
                const jml = t.items.reduce((a, it) => a + it.qty, 0)
                return (
                  <div key={t.id} className="tertahan-baris">
                    <div className="tertahan-info">
                      <b>{t.label}</b>
                      <small>{jml} item · {rupiah(Math.max(0, totalT - t.diskon))} · ditahan {jam(t.waktu)}</small>
                    </div>
                    <TombolHapus onHapus={() => simpanTertahan(tertahan.filter((x) => x.id !== t.id))} />
                    <button className="btn btn-primary btn-sm" onClick={() => lanjutkanPesanan(t)} disabled={keranjang.length > 0}>
                      Lanjutkan
                    </button>
                  </div>
                )
              })}
              {keranjang.length > 0 && (
                <div className="alert info" style={{ margin: 0 }}>Keranjang sekarang masih berisi. Tahan (F4) atau kosongkan dulu sebelum melanjutkan pesanan lain.</div>
              )}
            </div>
          )}
        </Modal>
      )}

      {tutupKas && kas && (
        <ModalTutupKas
          kas={kas}
          token={token}
          onTutup={() => setTutupKas(false)}
          onSelesai={() => { setTutupKas(false); setKas(null); kosongkan() }}
        />
      )}

      {modalBayar && (
        <ModalBayar
          total={total}
          metode={metode}
          setMetode={setMetode}
          onBatal={() => setModalBayar(false)}
          onSukses={selesaiBayar}
          onKasTutup={() => { setModalBayar(false); setKas(null) }}
          payload={{ keranjang, diskon: diskonValid, pakaiPajak, tipe, meja, pelangganId, token }}
        />
      )}

      {struk && pengaturan && (
        <ModalStruk
          data={struk}
          pengaturan={pengaturan}
          kasir={karyawan?.nama}
          onTutup={() => { setStruk(null); cariRef.current?.focus() }}
        />
      )}
    </div>
  )
}

function ModalBayar({
  total, metode, setMetode, onBatal, onSukses, onKasTutup, payload,
}: {
  total: number
  metode: MetodeBayar
  setMetode: (m: MetodeBayar) => void
  onBatal: () => void
  onSukses: (t: Transaksi) => void
  onKasTutup: () => void
  payload: {
    keranjang: ItemKeranjang[]; diskon: number; pakaiPajak: boolean
    tipe: TipePesanan; meja: string; pelangganId: number | null; token: string | null
  }
}) {
  const [bayar, setBayar] = useState(0)
  const [catatan, setCatatan] = useState('')
  const [proses, setProses] = useState(false)
  const [error, setError] = useState('')
  const uangRef = useRef<HTMLInputElement>(null)
  // satu kunci per checkout: klik ganda / kirim ulang setelah koneksi putus tidak membuat transaksi kedua
  const kunci = useRef(kunciBaru()).current
  const tunai = metode === 'tunai'
  const kembalian = bayar - total
  // uang pas + pecahan yang masuk akal (dibulatkan ke 5rb/10rb, lalu 20rb/50rb/100rb/...)
  const cepat = Array.from(new Set([
    total,
    Math.ceil(total / 5000) * 5000,
    Math.ceil(total / 10000) * 10000,
    ...[20000, 50000, 100000, 150000, 200000, 500000],
  ])).filter((n) => n >= total).sort((a, b) => a - b).slice(0, 5)

  // Esc = tutup popup bayar
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !proses) onBatal() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [proses, onBatal])

  function pilihCepat(n: number) {
    setBayar(n)
    setError('')
    uangRef.current?.focus()
  }

  async function proses_() {
    if (proses) return
    if (tunai && bayar < total) return setError('Uang bayar kurang')
    setProses(true)
    setError('')
    const { data, error } = await supabase.rpc('buat_transaksi', {
      p_token: payload.token,
      p_items: payload.keranjang.map((i) => ({
        produk_id: i.produk.id, qty: i.qty, ...(i.catatan?.trim() ? { catatan: i.catatan.trim() } : {}),
      })),
      p_diskon: payload.diskon,
      p_metode: metode,
      p_bayar: tunai ? bayar : total,
      p_pakai_pajak: payload.pakaiPajak,
      p_tipe: payload.tipe,
      p_meja: payload.tipe === 'dine_in' ? payload.meja : null,
      p_pelanggan_id: payload.pelangganId,
      p_catatan: catatan,
      p_kunci: kunci,
    })
    setProses(false)
    if (error) {
      if (error.message.includes('Kas belum dibuka')) {
        toast('Kas sudah ditutup. Buka kas lagi untuk melanjutkan.', 'error')
        return onKasTutup()
      }
      return setError(pesanError(error))
    }
    toast('Transaksi tersimpan')
    onSukses(data as Transaksi)
  }

  return (
    <div className="modal-latar" onClick={onBatal}>
      <div className="modal modal-bayar" onClick={(e) => e.stopPropagation()}>
        <div className="modal-kepala">
          <h3>Pembayaran</h3>
          <button className="icon-btn" onClick={onBatal}><X size={18} /></button>
        </div>
        <div className="bayar-grid">
          <div className="bayar-kiri">
            <div className="bayar-total">
              <small>Total Bayar</small>
              <b>{rupiah(total)}</b>
            </div>
            <div className="metode-grid">
              {metodeList.map(({ id, label, icon: Icon }) => (
                <button key={id} className={`metode ${metode === id ? 'aktif' : ''}`} onClick={() => setMetode(id)}>
                  <Icon size={17} /> {label}
                </button>
              ))}
            </div>
            <input
              className="input"
              placeholder="Catatan pesanan (opsional)"
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
            />
          </div>

          <div className="bayar-kanan">
            {tunai ? (
              <>
                <label className="field-label">Uang diterima</label>
                <div className="input-uang">
                  <span>Rp</span>
                  <input
                    ref={uangRef}
                    className="input input-besar"
                    inputMode="numeric"
                    autoFocus
                    value={bayar ? bayar.toLocaleString('id-ID') : ''}
                    placeholder="Ketik nominal"
                    onChange={(e) => { setBayar(Number(e.target.value.replace(/\D/g, '').slice(0, 10)) || 0); setError('') }}
                    onKeyDown={(e) => e.key === 'Enter' && proses_()}
                  />
                </div>
                <div className="chip-baris">
                  {cepat.map((n) => (
                    <button key={n} className={`chip ${bayar === n ? 'aktif' : ''}`} onClick={() => pilihCepat(n)}>
                      {n === total ? 'Uang pas' : rupiah(n)}
                    </button>
                  ))}
                </div>
                <div className={`kembalian ${kembalian < 0 ? 'kurang' : ''}`}>
                  <span>{kembalian < 0 ? 'Kurang' : 'Kembalian'}</span>
                  <b>{rupiah(Math.abs(kembalian))}</b>
                </div>
              </>
            ) : (
              <div className="alert info" style={{ marginTop: 0 }}>
                Pembayaran <b>{metode.toUpperCase()}</b> dicatat sebesar total. Pastikan pembayaran pelanggan sudah diterima.
              </div>
            )}
            {error && <div className="alert error" style={{ marginTop: 0 }}>{error}</div>}
            <button className="btn btn-primary btn-block btn-lg bayar-selesai" disabled={proses || (tunai && bayar < total)} onClick={proses_}>
              <CheckCircle2 size={18} /> {proses ? 'Menyimpan...' : 'Selesaikan Transaksi'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function ModalStruk({
  data, pengaturan, kasir, onTutup,
}: {
  data: { trx: Transaksi; items: TransaksiDetail[]; pelanggan: string | null }
  pengaturan: Pengaturan
  kasir?: string
  onTutup: () => void
}) {
  return (
    <div className="modal-latar">
      <div className="modal modal-struk">
        <div className="sukses-ikon"><CheckCircle2 size={44} /></div>
        <h3>Transaksi Berhasil</h3>
        <Struk trx={data.trx} items={data.items} pengaturan={pengaturan} kasir={kasir} pelanggan={data.pelanggan} />
        <div className="modal-aksi">
          <button className="btn btn-outline" onClick={() => window.print()}><Printer size={17} /> Cetak Struk</button>
          <button className="btn btn-primary" onClick={onTutup} autoFocus>Transaksi Baru</button>
        </div>
      </div>
    </div>
  )
}

/** Hapus dua langkah: klik pertama minta yakin, klik kedua menghapus */
function TombolHapus({ onHapus }: { onHapus: () => void }) {
  const [yakin, setYakin] = useState(false)
  useEffect(() => {
    if (!yakin) return
    const t = setTimeout(() => setYakin(false), 3000)
    return () => clearTimeout(t)
  }, [yakin])
  return (
    <button
      className={`btn btn-sm ${yakin ? 'btn-bahaya' : 'btn-outline'}`}
      onClick={() => (yakin ? onHapus() : setYakin(true))}
      title="Buang pesanan tertahan ini"
    >
      {yakin ? 'Yakin hapus?' : <Trash2 size={14} />}
    </button>
  )
}
