import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import {
  BarChart3, Box, Eye, EyeOff, Lock, LogIn, ShieldCheck, User, Users, Zap,
  Printer, ScanBarcode,
} from 'lucide-react'
import Logo from '../components/Logo'
import { useAuth } from '../context/AuthContext'
import { supabaseSiap } from '../lib/supabase'

const fitur = [
  { icon: Zap, label: 'Transaksi Cepat' },
  { icon: Box, label: 'Kelola Stok' },
  { icon: BarChart3, label: 'Laporan Lengkap' },
  { icon: Users, label: 'Multi User & Shift' },
]

export default function Login() {
  const { session, profile, masuk, masukGoogle, pesanAkun } = useAuth()
  const [identitas, setIdentitas] = useState('')
  const [password, setPassword] = useState('')
  const [lihat, setLihat] = useState(false)
  const [ingat, setIngat] = useState(true)
  const [proses, setProses] = useState(false)
  const [pesan, setPesan] = useState<{ tipe: 'error' | 'info'; teks: string } | null>(null)

  if (session && profile) return <Navigate to="/kasir" replace />

  async function google() {
    setPesan(null)
    try {
      await masukGoogle()
    } catch (err) {
      setPesan({ tipe: 'error', teks: (err as Error).message })
    }
  }

  async function kirim(e: FormEvent) {
    e.preventDefault()
    if (!identitas || !password) {
      setPesan({ tipe: 'error', teks: 'Username/email dan password wajib diisi' })
      return
    }
    setProses(true)
    setPesan(null)
    try {
      await masuk(identitas, password, ingat)
    } catch (err) {
      setPesan({ tipe: 'error', teks: (err as Error).message })
    } finally {
      setProses(false)
    }
  }

  return (
    <div className="login-page">
      <section className="login-hero">
        <Logo size={46} />
        <h1>
          Solusi Kasir Online
          <br />
          untuk <span>Bisnis Anda</span>
        </h1>
        <div className="hero-garis" />
        <p>Kelola penjualan, stok, pelanggan, dan laporan bisnis secara terintegrasi, cepat, dan akurat.</p>

        <div className="hero-ilustrasi" aria-hidden>
          <div className="ilus-monitor">
            <div className="ilus-layar">
              <div className="ilus-bar" />
              <div className="ilus-kartu-row">
                <span /><span /><span />
              </div>
              <div className="ilus-chart">
                {[40, 65, 50, 80, 60, 95, 75].map((h, i) => (
                  <i key={i} style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
            <div className="ilus-kaki" />
          </div>
          <div className="ilus-printer"><Printer size={34} /></div>
          <div className="ilus-scanner"><ScanBarcode size={30} /></div>
        </div>

        <div className="hero-fitur">
          {fitur.map(({ icon: Icon, label }) => (
            <div key={label} className="fitur-kartu">
              <Icon size={22} />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="login-form-wrap">
        <form className="login-card" onSubmit={kirim}>
          <div className="login-card-logo"><Logo size={40} /></div>
          <h2>Masuk ke Akun Anda</h2>
          <p className="muted">Gunakan akun yang terdaftar untuk mengakses sistem.</p>

          {!supabaseSiap && (
            <div className="alert info">File <b>.env</b> belum diisi. Lihat README bagian Setup Supabase.</div>
          )}
          {pesanAkun && !pesan && <div className="alert info">{pesanAkun}</div>}
          {pesan && <div className={`alert ${pesan.tipe}`}>{pesan.teks}</div>}

          <label className="field-label"><User size={16} /> Username / Email</label>
          <input
            className="input"
            placeholder="Masukkan username atau email"
            value={identitas}
            onChange={(e) => setIdentitas(e.target.value)}
            autoComplete="username"
            autoFocus
          />

          <label className="field-label"><Lock size={16} /> Password</label>
          <div className="input-icon-right">
            <input
              className="input"
              type={lihat ? 'text' : 'password'}
              placeholder="Masukkan password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
            <button type="button" onClick={() => setLihat(!lihat)} aria-label="Lihat password">
              {lihat ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <div className="login-baris">
            <label className="checkbox">
              <input type="checkbox" checked={ingat} onChange={(e) => setIngat(e.target.checked)} />
              Ingat saya
            </label>
            <button
              type="button"
              className="link"
              onClick={() => setPesan({ tipe: 'info', teks: 'Hubungi admin toko untuk mereset password Anda.' })}
            >
              Lupa password?
            </button>
          </div>

          <button className="btn btn-primary btn-block btn-lg" disabled={proses}>
            <LogIn size={18} /> {proses ? 'Memproses...' : 'Masuk'}
          </button>

          <div className="pemisah"><span>atau</span></div>

          <button type="button" className="btn btn-google btn-block btn-lg" onClick={google}>
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
            Masuk dengan Google
          </button>

          <p className="login-aman">
            <ShieldCheck size={15} /> Akses aman & terenkripsi (SSL)
          </p>
        </form>
      </section>
    </div>
  )
}
