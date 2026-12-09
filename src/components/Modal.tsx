import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface Props {
  judul?: ReactNode
  onTutup: () => void
  children: ReactNode
  lebar?: number
  aksi?: ReactNode
  /** true = panel dari kanan (untuk detail & form edit) */
  drawer?: boolean
}

export default function Modal({ judul, onTutup, children, lebar = 460, aksi, drawer }: Props) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onTutup()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onTutup])

  return (
    <div className={`modal-latar${drawer ? ' drawer' : ''}`} onMouseDown={onTutup}>
      <div
        className={`modal${drawer ? ' drawer' : ''}`}
        style={drawer ? { width: lebar } : { maxWidth: lebar }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {judul && (
          <div className="modal-kepala">
            <h3>{judul}</h3>
            <button className="icon-btn" onClick={onTutup} aria-label="Tutup"><X size={18} /></button>
          </div>
        )}
        <div className="modal-isi">{children}</div>
        {aksi && <div className="modal-kaki">{aksi}</div>}
      </div>
    </div>
  )
}

export function Konfirmasi({
  judul, pesan, labelYa = 'Ya, lanjutkan', bahaya, onYa, onBatal,
}: { judul: string; pesan: ReactNode; labelYa?: string; bahaya?: boolean; onYa: () => void; onBatal: () => void }) {
  return (
    <Modal
      judul={judul}
      onTutup={onBatal}
      lebar={400}
      aksi={
        <>
          <button className="btn btn-outline" onClick={onBatal}>Batal</button>
          <button className={`btn ${bahaya ? 'btn-bahaya' : 'btn-primary'}`} onClick={onYa}>{labelYa}</button>
        </>
      }
    >
      <p className="muted">{pesan}</p>
    </Modal>
  )
}
