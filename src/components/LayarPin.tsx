import { useEffect, useState } from 'react'
import { ArrowLeft, Delete, LogOut, ShieldCheck } from 'lucide-react'
import Logo from './Logo'
import { useAuth } from '../context/AuthContext'
import { useKaryawan } from '../context/KaryawanContext'
import { supabase } from '../lib/supabase'

/** Layar masuk karyawan dengan PIN (dan pembuatan PIN Pemilik saat pertama kali). */
export default function LayarPin() {
  const { keluar: keluarAkun, profile } = useAuth()
  const { masuk, buatPemilik } = useKaryawan()
  const [mode, setMode] = useState<'memuat' | 'pilih' | 'pin' | 'setup'>('memuat')
  const [daftar, setDaftar] = useState<{ id: number; nama: string; jabatan: string }[]>([])
  const [dipilih, setDipilih] = useState<{ id: number; nama: string; jabatan: string } | null>(null)
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [proses, setProses] = useState(false)
  // setup pemilik
  const [nama, setNama] = useState(profile?.nama && profile.nama !== 'Administrator' ? profile.nama : '')
  const [pin1, setPin1] = useState('')
  const [pin2, setPin2] = useState('')

  useEffect(() => {
    supabase.rpc('karyawan_untuk_masuk').then(({ data }) => {
      const list = (data as typeof daftar) ?? []
      setDaftar(list)
      setMode(list.length ? 'pilih' : 'setup')
    })
  }, [])

  async function kirim(nilai: string) {
    if (nilai.length < 4 || proses || !dipilih) return
    setProses(true)
    setError('')
    try {
      await masuk(dipilih.id, nilai)
    } catch (e) {
      setError((e as Error).message)
      setPin('')
    } finally {
      setProses(false)
    }
  }

  function tekan(d: string) {
    if (proses) return
    setError('')
    const baru = (pin + d).slice(0, 6)
    setPin(baru)
    if (baru.length === 6) kirim(baru)
  }

  // dukung keyboard fisik
  useEffect(() => {
    if (mode !== 'pin') return
    const h = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) tekan(e.key)
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1))
      else if (e.key === 'Enter') kirim(pin)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  async function simpanPemilik(e: React.FormEvent) {
    e.preventDefault()
    if (!/^[0-9]{4,6}$/.test(pin1)) return setError('PIN harus 4–6 angka')
    if (pin1 !== pin2) return setError('Konfirmasi PIN tidak sama')
    setProses(true)
    setError('')
    try {
      await buatPemilik(nama, pin1)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setProses(false)
    }
  }

  return (
    <div className="layar-pin">
      <div className="pin-kartu">
        <Logo size={38} />

        {mode === 'memuat' && <p className="muted" style={{ marginTop: 24 }}>Memuat...</p>}

        {mode === 'setup' && (
          <form onSubmit={simpanPemilik} className="pin-setup">
            <h2>Buat PIN Pemilik</h2>
            <p className="muted">Langkah pertama: buat akun Pemilik. Karyawan lain bisa ditambahkan nanti di Pengaturan.</p>
            <label className="field-label">Nama pemilik</label>
            <input className="input" autoFocus value={nama} onChange={(e) => setNama(e.target.value)} placeholder="mis. Abel" />
            <div className="form-2">
              <div>
                <label className="field-label">PIN (4–6 angka)</label>
                <input className="input" type="password" inputMode="numeric" maxLength={6} value={pin1}
                  onChange={(e) => setPin1(e.target.value.replace(/\D/g, ''))} />
              </div>
              <div>
                <label className="field-label">Ulangi PIN</label>
                <input className="input" type="password" inputMode="numeric" maxLength={6} value={pin2}
                  onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} />
              </div>
            </div>
            {error && <div className="alert error">{error}</div>}
            <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 18 }} disabled={proses}>
              <ShieldCheck size={18} /> {proses ? 'Menyimpan...' : 'Simpan & Masuk'}
            </button>
          </form>
        )}

        {mode === 'pilih' && (
          <>
            <h2 style={{ marginTop: 20 }}>Siapa yang bertugas?</h2>
            <p className="muted">Pilih nama Anda untuk mulai shift.</p>
            <div className="pilih-karyawan">
              {daftar.map((k) => (
                <button key={k.id} onClick={() => { setDipilih(k); setPin(''); setError(''); setMode('pin') }}>
                  <span className="avatar-besar">{k.nama.slice(0, 1).toUpperCase()}</span>
                  <b>{k.nama}</b>
                  <small>{k.jabatan}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {mode === 'pin' && dipilih && (
          <>
            <button className="pin-kembali" onClick={() => { setMode('pilih'); setPin(''); setError('') }}>
              <ArrowLeft size={15} /> Ganti orang
            </button>
            <span className="avatar-besar">{dipilih.nama.slice(0, 1).toUpperCase()}</span>
            <h2>Halo, {dipilih.nama}</h2>
            <p className="muted">Masukkan PIN Anda. Transaksi akan tercatat atas nama Anda.</p>
            <div className={`pin-titik ${error ? 'salah' : ''}`}>
              {Array.from({ length: 6 }).map((_, i) => <i key={i} className={i < pin.length ? 'isi' : ''} />)}
            </div>
            <div className="pin-pesan">{error || (proses ? 'Memeriksa...' : ' ')}</div>
            <div className="pin-pad">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button key={d} onClick={() => tekan(d)}>{d}</button>
              ))}
              <button className="pin-aksi" onClick={() => setPin('')}>Hapus</button>
              <button onClick={() => tekan('0')}>0</button>
              <button className="pin-aksi" onClick={() => setPin((p) => p.slice(0, -1))} aria-label="Hapus satu"><Delete size={20} /></button>
            </div>
            <button className="btn btn-primary btn-block btn-lg" disabled={pin.length < 4 || proses} onClick={() => kirim(pin)}>
              Masuk
            </button>
          </>
        )}

        <button className="link pin-keluar" onClick={keluarAkun}>
          <LogOut size={14} /> Keluar dari akun perangkat
        </button>
      </div>
    </div>
  )
}
