import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import {
  BarChart3, Bell, Box, ChevronDown, Layers, Lock, LogOut, RefreshCcw, Maximize, Minimize, Moon, ReceiptText, Settings,
  ShoppingCart, Store, Sun, User, UserRound,
} from 'lucide-react'
import Logo from './Logo'
import Toaster from './Toaster'
import { useAuth } from '../context/AuthContext'
import { useKaryawan } from '../context/KaryawanContext'
import type { KunciIzin } from '../types'
import { supabase } from '../lib/supabase'
import { temaTersimpan, terapkanTema, type Tema } from '../lib/tema'

export const menu: { to: string; label: string; icon: typeof ShoppingCart; izin: KunciIzin }[] = [
  { to: '/kasir', label: 'Kasir (POS)', icon: ShoppingCart, izin: 'kasir' },
  { to: '/transaksi', label: 'Transaksi', icon: ReceiptText, izin: 'transaksi' },
  { to: '/produk', label: 'Produk', icon: Box, izin: 'produk' },
  { to: '/stok', label: 'Stok', icon: Layers, izin: 'stok' },
  { to: '/pelanggan', label: 'Pelanggan', icon: User, izin: 'pelanggan' },
  { to: '/laporan', label: 'Laporan', icon: BarChart3, izin: 'laporan' },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings, izin: 'pengaturan' },
]

export default function Layout() {
  const { keluar } = useAuth()
  const { karyawan, boleh, kunci } = useKaryawan()
  const [namaToko, setNamaToko] = useState('Toko Saya')
  const [online, setOnline] = useState(navigator.onLine)
  const [layarPenuh, setLayarPenuh] = useState(false)
  const [menuUser, setMenuUser] = useState(false)
  const userRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    supabase.from('pengaturan').select('nama_toko').eq('id', 1).single()
      .then(({ data }) => data && setNamaToko(data.nama_toko))

    const on = () => setOnline(true)
    const off = () => setOnline(false)
    const fs = () => setLayarPenuh(Boolean(document.fullscreenElement))
    const klikLuar = (e: MouseEvent) => {
      if (userRef.current && !userRef.current.contains(e.target as Node)) setMenuUser(false)
    }
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    document.addEventListener('fullscreenchange', fs)
    document.addEventListener('mousedown', klikLuar)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
      document.removeEventListener('fullscreenchange', fs)
      document.removeEventListener('mousedown', klikLuar)
    }
  }, [])

  function toggleLayarPenuh() {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen()
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-logo"><Logo size={34} subtitle={false} /></div>

        <div className="toko-pilih">
          <Store size={18} /> <span>{namaToko}</span>
        </div>

        <span className={`badge-status ${online ? 'on' : 'off'}`}>
          <i /> {online ? 'Online' : 'Offline'}
        </span>

        <div className="topbar-kanan">
          <TombolTema />
          <button className="icon-btn" onClick={toggleLayarPenuh} title="Layar penuh">
            {layarPenuh ? <Minimize size={19} /> : <Maximize size={19} />}
          </button>
          <button className="btn-shift" onClick={kunci} title="Akhiri sesi & ganti karyawan">
            <RefreshCcw size={16} /> Ganti Shift
          </button>
          <NotifStok />
          <div className="user-menu" ref={userRef}>
            <button className="user-btn" onClick={() => setMenuUser(!menuUser)}>
              <span className="avatar"><UserRound size={18} /></span>
              <span>{karyawan?.nama ?? '...'}</span>
              <ChevronDown size={16} />
            </button>
            {menuUser && (
              <div className="dropdown">
                <div className="dropdown-info">
                  <b>{karyawan?.nama}</b>
                  <small>{karyawan?.jabatan}</small>
                </div>
                <button className="netral" onClick={() => { setMenuUser(false); kunci() }}>
                  <RefreshCcw size={16} /> Ganti shift / karyawan
                </button>
                <button onClick={keluar}><LogOut size={16} /> Keluar akun perangkat</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <aside className="sidebar">
        {menu.filter((m) => boleh(m.izin)).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `nav-item${isActive ? ' aktif' : ''}`}>
            <Icon size={19} />
            <span>{label}</span>
          </NavLink>
        ))}
        <button className="sidebar-bawah" onClick={kunci} title="Kunci & ganti karyawan">
          <span className="avatar kecil"><UserRound size={14} /></span>
          <div>
            <b>{karyawan?.nama}</b>
            <small>{karyawan?.jabatan}</small>
          </div>
          <Lock size={15} className="sidebar-kunci" />
        </button>
      </aside>

      <main className="konten">
        <Outlet context={{ setNamaToko }} />
      </main>
      <Toaster />
    </div>
  )
}

function NotifStok() {
  const [buka, setBuka] = useState(false)
  const [menipis, setMenipis] = useState<{ id: number; nama: string; stok: number; satuan: string }[]>([])
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const muat = () =>
      supabase.from('bahan').select('id,nama,stok,stok_min,satuan').eq('aktif', true).then(({ data }) =>
        setMenipis((data ?? []).filter((b) => Number(b.stok) <= Number(b.stok_min))))
    muat()
    const t = setInterval(muat, 60000)
    const klik = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setBuka(false)
    document.addEventListener('mousedown', klik)
    return () => { clearInterval(t); document.removeEventListener('mousedown', klik) }
  }, [])

  return (
    <div className="user-menu" ref={ref}>
      <button className="icon-btn notif" title="Notifikasi stok" onClick={() => setBuka(!buka)}>
        <Bell size={19} />{menipis.length > 0 && <i />}
      </button>
      {buka && (
        <div className="dropdown notif-panel">
          <div className="dropdown-info"><b>Stok bahan menipis</b><small>{menipis.length} bahan perlu dibeli</small></div>
          {menipis.length === 0 && <div className="kosong kecil">Semua bahan aman 👍</div>}
          {menipis.slice(0, 8).map((b) => (
            <NavLink key={b.id} to="/stok" className="notif-item" onClick={() => setBuka(false)}>
              <span>{b.nama}</span>
              <b className={Number(b.stok) <= 0 ? 'merah' : 'oranye'}>{Number(b.stok).toLocaleString('id-ID')} {b.satuan}</b>
            </NavLink>
          ))}
        </div>
      )}
    </div>
  )
}

function TombolTema() {
  const [tema, setTema] = useState<Tema>(temaTersimpan)
  function ganti() {
    const t: Tema = tema === 'gelap' ? 'terang' : 'gelap'
    terapkanTema(t)
    setTema(t)
  }
  return (
    <button className="icon-btn ganti-tema" onClick={ganti} title={tema === 'gelap' ? 'Mode terang' : 'Mode gelap'} aria-label="Ganti tema">
      {tema === 'gelap' ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  )
}
