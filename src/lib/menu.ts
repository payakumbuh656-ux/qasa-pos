import { BarChart3, Box, Layers, ReceiptText, Settings, ShoppingCart, User } from 'lucide-react'
import type { KunciIzin } from '../types'

/** Menu samping; tiap halaman hanya tampil untuk karyawan yang punya izinnya */
export const menu: { to: string; label: string; icon: typeof ShoppingCart; izin: KunciIzin }[] = [
  { to: '/kasir', label: 'Kasir (POS)', icon: ShoppingCart, izin: 'kasir' },
  { to: '/transaksi', label: 'Transaksi', icon: ReceiptText, izin: 'transaksi' },
  { to: '/produk', label: 'Produk', icon: Box, izin: 'produk' },
  { to: '/stok', label: 'Stok', icon: Layers, izin: 'stok' },
  { to: '/pelanggan', label: 'Pelanggan', icon: User, izin: 'pelanggan' },
  { to: '/laporan', label: 'Laporan', icon: BarChart3, izin: 'laporan' },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings, izin: 'pengaturan' },
]
