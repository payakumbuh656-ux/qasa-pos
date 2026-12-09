export type Role = 'admin' | 'kasir'
export type MetodeBayar = 'tunai' | 'kartu' | 'qris' | 'lainnya'
export type TipePesanan = 'dine_in' | 'take_away'

export interface Profile {
  id: string
  nama: string
  username: string | null
  role: Role
  aktif: boolean
}

export const DAFTAR_IZIN = [
  { kunci: 'kasir', pendek: 'Kasir', label: 'Berjualan di kasir', grup: 'Kasir & transaksi' },
  { kunci: 'transaksi', pendek: 'Riwayat', label: 'Lihat riwayat transaksi & cetak ulang', grup: 'Kasir & transaksi' },
  { kunci: 'diskon', pendek: 'Diskon', label: 'Memberi diskon', grup: 'Diskon & pembatalan' },
  { kunci: 'batal', pendek: 'Batal', label: 'Membatalkan transaksi', grup: 'Diskon & pembatalan' },
  { kunci: 'produk', pendek: 'Menu', label: 'Kelola menu, resep & kategori', grup: 'Produk & stok' },
  { kunci: 'stok', pendek: 'Stok', label: 'Stok masuk, terbuang & kelola bahan', grup: 'Produk & stok' },
  { kunci: 'opname', pendek: 'Opname', label: 'Stok opname (hitung fisik)', grup: 'Produk & stok' },
  { kunci: 'pelanggan', pendek: 'Pelanggan', label: 'Kelola pelanggan', grup: 'Kasir & transaksi' },
  { kunci: 'laporan', pendek: 'Laporan', label: 'Lihat laporan keuangan', grup: 'Laporan & pengaturan' },
  { kunci: 'pengaturan', pendek: 'Pengaturan', label: 'Pengaturan toko & karyawan', grup: 'Laporan & pengaturan' },
] as const

export type KunciIzin = (typeof DAFTAR_IZIN)[number]['kunci']
export type Izin = Partial<Record<KunciIzin, boolean>>

export interface Karyawan {
  id: number
  nama: string
  jabatan: string
  izin: Izin
  aktif: boolean
  created_at?: string
}

export interface Kategori {
  id: number
  nama: string
  ikon: string
  urutan: number
}

export interface Bahan {
  id: number
  nama: string
  satuan: string
  stok: number
  stok_min: number
  harga_satuan: number
  aktif: boolean
}

/** Baris dari view produk_stok */
export interface Produk {
  id: number
  kategori_id: number | null
  sku: string | null
  nama: string
  harga: number
  gambar_url: string | null
  aktif: boolean
  hpp: number
  porsi: number | null // null = menu tanpa resep (stok tidak dilacak)
  jumlah_bahan: number
}

export interface ResepItem {
  bahan_id: number
  qty: number
}

export interface Pelanggan {
  id: number
  nama: string
  telepon: string | null
  catatan: string | null
  created_at: string
}

export interface Pengaturan {
  nama_toko: string
  alamat: string | null
  telepon: string | null
  pajak_persen: number
  pajak_aktif: boolean
  footer_struk: string | null
}

export interface Transaksi {
  id: number
  no_transaksi: string
  kasir_id: string
  karyawan_nama: string | null
  dibatalkan_oleh: string | null
  pelanggan_id: number | null
  tipe_pesanan: TipePesanan
  meja: string | null
  catatan: string | null
  subtotal: number
  diskon: number
  pajak: number
  total: number
  hpp: number
  metode_bayar: MetodeBayar
  bayar: number
  kembalian: number
  status: 'selesai' | 'batal'
  alasan_batal: string | null
  tanggal: string
  sesi_kas_id: number | null
  created_at: string
}

/** Ringkasan satu sesi kas (laci uang) */
export interface SesiKas {
  id: number
  dibuka_oleh: string
  dibuka_at: string
  modal_awal: number
  ditutup_oleh: string | null
  ditutup_at: string | null
  kas_fisik: number | null
  selisih: number | null
  catatan: string | null
  penjualan_tunai: number
  pengembalian_tunai: number
  non_tunai: number
  jumlah_transaksi: number
  kas_seharusnya: number
}

export interface LogAktivitas {
  id: number
  waktu: string
  oleh: string
  tabel: string
  aksi: string
  data_id: string | null
  nama: string | null
  perubahan: Record<string, unknown> | null
}

export interface TransaksiDetail {
  id?: number
  nama_produk: string
  harga: number
  qty: number
  subtotal: number
  catatan?: string | null
}

export interface ItemKeranjang {
  produk: Produk
  qty: number
  /** catatan khusus item, mis. "kurang gula" */
  catatan?: string
}

/** Pesanan yang ditahan (open bill) — disimpan di perangkat ini */
export interface PesananTertahan {
  id: string
  label: string
  waktu: string
  items: { produk_id: number; qty: number; catatan?: string }[]
  diskon: number
  tipe: TipePesanan
  meja: string
  pelangganId: number | null
}
