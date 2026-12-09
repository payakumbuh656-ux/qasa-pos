import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Info, Save, ShieldCheck, Store, Users } from 'lucide-react'
import KelolaKaryawan from '../components/KelolaKaryawan'
import LogAktivitas from '../components/LogAktivitas'
import { useAuth } from '../context/AuthContext'
import { useKaryawan } from '../context/KaryawanContext'
import { supabase } from '../lib/supabase'
import { pesanError } from '../lib/format'
import { toast } from '../lib/toast'
import type { Pengaturan as TPengaturan, Profile } from '../types'

export default function Pengaturan() {
  const { profile } = useAuth()
  const { token } = useKaryawan()
  // halaman ini hanya terbuka untuk karyawan berizin "pengaturan";
  // akun login perangkat hanya bisa diubah dari perangkat berperan admin
  const admin = profile?.role === 'admin'
  const { setNamaToko } = useOutletContext<{ setNamaToko: (n: string) => void }>()
  const [f, setF] = useState<TPengaturan | null>(null)
  const [users, setUsers] = useState<Profile[]>([])
  const [proses, setProses] = useState(false)

  useEffect(() => {
    supabase.from('pengaturan').select('*').eq('id', 1).single().then(({ data }) => setF(data))
    supabase.from('profiles').select('*').order('created_at').then(({ data }) => setUsers(data ?? []))
  }, [])

  async function simpan() {
    if (!f) return
    setProses(true)
    const { error } = await supabase.rpc('simpan_pengaturan', {
      p_token: token, p_nama_toko: f.nama_toko, p_alamat: f.alamat, p_telepon: f.telepon,
      p_pajak_persen: Number(f.pajak_persen), p_pajak_aktif: f.pajak_aktif, p_footer_struk: f.footer_struk,
    })
    setProses(false)
    if (error) return toast(pesanError(error), 'error')
    setNamaToko(f.nama_toko.trim())
    toast('Pengaturan disimpan')
  }

  async function ubahUser(u: Profile, isi: Partial<Profile>) {
    if (u.id === profile?.id && (isi.role === 'kasir' || isi.aktif === false)) {
      return toast('Tidak bisa menurunkan / menonaktifkan akun sendiri', 'error')
    }
    const { error } = await supabase.rpc('ubah_akun_perangkat', {
      p_token: token, p_id: u.id, p_role: isi.role ?? null, p_aktif: isi.aktif ?? null,
    })
    if (error) return toast(pesanError(error), 'error')
    setUsers(users.map((x) => (x.id === u.id ? { ...x, ...isi } : x)))
    toast(`Akun ${u.nama} diperbarui`)
  }

  if (!f) return <div className="halaman"><div className="kosong">Memuat...</div></div>

  return (
    <div className="halaman">
      <div className="halaman-kepala">
        <div>
          <h1 className="judul">Pengaturan</h1>
          <p className="muted">Profil toko, pajak, struk, dan akun pengguna.</p>
        </div>
        <button className="btn btn-primary" disabled={proses} onClick={simpan}><Save size={17} /> {proses ? 'Menyimpan...' : 'Simpan'}</button>
      </div>

      <KelolaKaryawan />

      <div className="pengaturan-grid">
        <section className="panel-kartu">
          <h3><Store size={18} /> Profil toko</h3>
          <fieldset>
            <label className="field-label">Nama toko</label>
            <input className="input" value={f.nama_toko} onChange={(e) => setF({ ...f, nama_toko: e.target.value })} />
            <label className="field-label">Alamat</label>
            <input className="input" value={f.alamat ?? ''} onChange={(e) => setF({ ...f, alamat: e.target.value })} />
            <label className="field-label">Telepon</label>
            <input className="input" value={f.telepon ?? ''} onChange={(e) => setF({ ...f, telepon: e.target.value })} />
          </fieldset>
        </section>

        <section className="panel-kartu">
          <h3><ShieldCheck size={18} /> Pajak & struk</h3>
          <fieldset>
            <div className="baris-toggle">
              <div><b>PPN otomatis aktif</b><small className="muted">Kasir tetap bisa mematikan per transaksi</small></div>
              <button type="button" className={`toggle besar ${f.pajak_aktif ? 'on' : ''}`} onClick={() => setF({ ...f, pajak_aktif: !f.pajak_aktif })}><i /></button>
            </div>
            <label className="field-label">Tarif pajak (%)</label>
            <input className="input" type="number" min={0} max={100} step="0.5" value={f.pajak_persen} onChange={(e) => setF({ ...f, pajak_persen: Number(e.target.value) })} />
            <label className="field-label">Pesan di bawah struk</label>
            <input className="input" value={f.footer_struk ?? ''} onChange={(e) => setF({ ...f, footer_struk: e.target.value })} />
          </fieldset>
        </section>

        <section className="panel-kartu lebar">
          <h3><Users size={18} /> Akun login perangkat</h3>
          <p className="hint" style={{ marginTop: -6, marginBottom: 10 }}>
            Akun untuk membuka Qasa di perangkat (email / Google). Karyawan masuk dengan PIN di bagian <b>Karyawan & Hak Akses</b>.
          </p>
          <div className="tabel-wrap datar">
            <table className="tabel">
              <thead><tr><th>Nama</th><th>Username</th><th>Peran</th><th>Status</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td><b>{u.nama}</b>{u.id === profile?.id && <span className="badge biru" style={{ marginLeft: 8 }}>Anda</span>}</td>
                    <td>{u.username}</td>
                    <td>
                      {admin ? (
                        <select className="input input-kecil" value={u.role} onChange={(e) => ubahUser(u, { role: e.target.value as Profile['role'] })}>
                          <option value="admin">Admin</option>
                          <option value="kasir">Kasir</option>
                        </select>
                      ) : (u.role === 'admin' ? 'Admin' : 'Kasir')}
                    </td>
                    <td>
                      {admin ? (
                        <button className={`toggle ${u.aktif ? 'on' : ''}`} onClick={() => ubahUser(u, { aktif: !u.aktif })}><i /></button>
                      ) : (u.aktif ? 'Aktif' : 'Nonaktif')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {admin && (
            <p className="hint ikon-teks">
              <Info size={15} /> Akun perangkat baru dibuat lewat Supabase → Authentication → Add user, atau login Google lalu diaktifkan di sini. Karyawan cukup ditambahkan di bagian Karyawan & Hak Akses di atas.
            </p>
          )}
        </section>
      </div>

      <LogAktivitas />
    </div>
  )
}
