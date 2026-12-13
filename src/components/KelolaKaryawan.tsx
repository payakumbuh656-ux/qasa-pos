import { useEffect, useState } from 'react'
import { KeyRound, Pencil, Plus, Trash2, UserCog } from 'lucide-react'
import Modal, { Konfirmasi } from './Modal'
import { useKaryawan } from '../context/useKaryawan'
import { supabase } from '../lib/supabase'
import { pesanError } from '../lib/format'
import { toast } from '../lib/toast'
import { DAFTAR_IZIN, type Izin, type Karyawan, type KunciIzin } from '../types'

const SEMUA = Object.fromEntries(DAFTAR_IZIN.map((i) => [i.kunci, true])) as Izin

/** Template hak akses per jabatan — bisa diubah manual setelah dipilih */
const JABATAN: { nama: string; izin: Izin }[] = [
  { nama: 'Pemilik', izin: SEMUA },
  { nama: 'Manajer', izin: { ...SEMUA, pengaturan: false } },
  { nama: 'Kasir', izin: { kasir: true, transaksi: true, pelanggan: true } },
  { nama: 'Dapur / Gudang', izin: { stok: true, opname: true } },
]

const GRUP = Array.from(new Set(DAFTAR_IZIN.map((i) => i.grup)))

export default function KelolaKaryawan() {
  const { token, karyawan: saya } = useKaryawan()
  const [list, setList] = useState<Karyawan[]>([])
  const [edit, setEdit] = useState<Partial<Karyawan> | null>(null)

  const [versi, setVersi] = useState(0)
  const muat = () => setVersi((v) => v + 1)

  useEffect(() => {
    let aktif = true // abaikan jawaban lama kalau komponen sudah berganti / dimuat ulang
    supabase.rpc('daftar_karyawan', { p_token: token }).then(({ data, error }) => {
      if (!aktif) return
      if (error) return toast(pesanError(error), 'error')
      setList((data as Karyawan[]) ?? [])
    })
    return () => { aktif = false }
  }, [token, versi])

  return (
    <section className="panel-kartu">
      <div className="panel-kepala-baris">
        <h3><UserCog size={18} /> Karyawan & Hak Akses</h3>
        <button className="btn btn-primary btn-sm" onClick={() => setEdit({ jabatan: 'Kasir', izin: JABATAN[2].izin, aktif: true })}>
          <Plus size={16} /> Tambah Karyawan
        </button>
      </div>
      <div className="tabel-wrap datar">
        <table className="tabel">
          <thead>
            <tr><th>Nama</th><th>Jabatan</th><th>Hak akses</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={5} className="kosong kecil">Belum ada karyawan</td></tr>}
            {list.map((k) => {
              const akses = DAFTAR_IZIN.filter((i) => k.izin?.[i.kunci])
              return (
                <tr key={k.id} className="bisa-klik" onClick={() => setEdit(k)}>
                  <td>
                    <div className="sel-produk">
                      <div className="thumb bulat">{k.nama.slice(0, 1).toUpperCase()}</div>
                      <div><b>{k.nama}</b>{k.id === saya?.id && <small className="muted">Sedang masuk</small>}</div>
                    </div>
                  </td>
                  <td>{k.jabatan}</td>
                  <td>
                    {akses.length === DAFTAR_IZIN.length ? (
                      <span className="badge ungu">Semua akses</span>
                    ) : (
                      <div className="chip-izin">
                        {akses.length ? akses.map((a) => <span key={a.kunci}>{a.pendek}</span>) : <em className="muted">Tidak ada</em>}
                      </div>
                    )}
                  </td>
                  <td><span className={`badge ${k.aktif ? 'hijau' : 'abu'}`}>{k.aktif ? 'Aktif' : 'Nonaktif'}</span></td>
                  <td className="kanan"><Pencil size={16} className="muted" /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {edit && <FormKaryawan awal={edit} diriSendiri={edit.id === saya?.id} onTutup={() => setEdit(null)} onSelesai={() => { setEdit(null); muat() }} />}
    </section>
  )
}

function FormKaryawan({
  awal, diriSendiri, onTutup, onSelesai,
}: { awal: Partial<Karyawan>; diriSendiri: boolean; onTutup: () => void; onSelesai: () => void }) {
  const { token } = useKaryawan()
  const baru = !awal.id
  const [nama, setNama] = useState(awal.nama ?? '')
  const [jabatan, setJabatan] = useState(awal.jabatan ?? 'Kasir')
  const [izin, setIzin] = useState<Izin>(awal.izin ?? {})
  const [aktif, setAktif] = useState(awal.aktif ?? true)
  const [pin, setPin] = useState('')
  const [proses, setProses] = useState(false)
  const [hapus, setHapus] = useState(false)

  function pilihJabatan(j: string) {
    setJabatan(j)
    const t = JABATAN.find((x) => x.nama === j)
    if (t) setIzin(t.izin)
  }
  const ubah = (k: KunciIzin) => setIzin({ ...izin, [k]: !izin[k] })

  async function simpan() {
    if (!nama.trim()) return toast('Nama wajib diisi', 'error')
    if (baru && !pin) return toast('PIN wajib diisi', 'error')
    if (pin && !/^[0-9]{4,6}$/.test(pin)) return toast('PIN harus 4–6 angka', 'error')
    setProses(true)
    const { error } = await supabase.rpc('simpan_karyawan', {
      p_token: token, p_id: awal.id ?? null, p_nama: nama, p_jabatan: jabatan, p_pin: pin || null, p_izin: izin, p_aktif: aktif,
    })
    setProses(false)
    if (error) return toast(pesanError(error), 'error')
    toast(baru ? `${nama} ditambahkan` : `Data ${nama} diperbarui`)
    onSelesai()
  }

  async function hapusData() {
    const { error } = await supabase.rpc('hapus_karyawan', { p_token: token, p_id: awal.id })
    if (error) return toast(pesanError(error), 'error')
    toast(`${awal.nama} dihapus`)
    onSelesai()
  }

  return (
    <>
      <Modal
        judul={baru ? 'Tambah Karyawan' : `Edit ${awal.nama}`}
        onTutup={onTutup}
        lebar={480}
        drawer
        aksi={
          <>
            {!baru && !diriSendiri && (
              <button className="btn btn-outline merah kiri" onClick={() => setHapus(true)}><Trash2 size={16} /> Hapus</button>
            )}
            <button className="btn btn-outline" onClick={onTutup}>Batal</button>
            <button className="btn btn-primary" disabled={proses} onClick={simpan}>{proses ? 'Menyimpan...' : 'Simpan'}</button>
          </>
        }
      >
        <label className="field-label">Nama karyawan</label>
        <input className="input" autoFocus value={nama} onChange={(e) => setNama(e.target.value)} placeholder="mis. Sinta" />

        <div className="form-2">
          <div>
            <label className="field-label">Jabatan</label>
            <select className="input" value={JABATAN.some((j) => j.nama === jabatan) ? jabatan : ''} onChange={(e) => pilihJabatan(e.target.value)}>
              {!JABATAN.some((j) => j.nama === jabatan) && <option value="">{jabatan}</option>}
              {JABATAN.map((j) => <option key={j.nama}>{j.nama}</option>)}
            </select>
          </div>
          <div>
            <label className="field-label"><KeyRound size={14} /> PIN {baru ? '(4–6 angka)' : 'baru'}</label>
            <input
              className="input" type="password" inputMode="numeric" maxLength={6} autoComplete="new-password"
              placeholder={baru ? '••••' : 'Kosongkan jika tetap'}
              value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            />
          </div>
        </div>
        <p className="hint">Memilih jabatan mengisi hak akses otomatis. Centang di bawah untuk menyesuaikan.</p>

        <div className="izin-daftar">
          {GRUP.map((g) => (
            <div key={g} className="izin-grup">
              <div className="izin-judul">{g}</div>
              {DAFTAR_IZIN.filter((i) => i.grup === g).map((i) => (
                <label key={i.kunci} className="izin-baris">
                  <span>{i.label}</span>
                  <button
                    type="button"
                    className={`toggle ${izin[i.kunci] ? 'on' : ''}`}
                    disabled={diriSendiri && i.kunci === 'pengaturan'}
                    onClick={() => ubah(i.kunci)}
                  ><i /></button>
                </label>
              ))}
            </div>
          ))}
        </div>

        <label className="izin-baris aktif-baris">
          <span><b>Akun aktif</b><small className="muted">Karyawan nonaktif tidak bisa masuk dengan PIN</small></span>
          <button type="button" className={`toggle ${aktif ? 'on' : ''}`} disabled={diriSendiri} onClick={() => setAktif(!aktif)}><i /></button>
        </label>
      </Modal>
      {hapus && (
        <Konfirmasi
          judul="Hapus karyawan?"
          pesan={<><b>{awal.nama}</b> tidak bisa masuk lagi. Riwayat transaksi tetap mencatat namanya.</>}
          labelYa="Hapus"
          bahaya
          onBatal={() => setHapus(false)}
          onYa={hapusData}
        />
      )}
    </>
  )
}
