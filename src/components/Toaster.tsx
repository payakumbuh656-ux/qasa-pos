import { useEffect, useState } from 'react'
import { CheckCircle2, Info, XCircle } from 'lucide-react'
import { dengarToast, type Toast } from '../lib/toast'

const ikon = { sukses: CheckCircle2, error: XCircle, info: Info }

export default function Toaster() {
  const [list, setList] = useState<Toast[]>([])
  useEffect(
    () =>
      dengarToast((t) => {
        setList((l) => [...l, t])
        setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), 3500)
      }),
    [],
  )
  return (
    <div className="toaster">
      {list.map((t) => {
        const Icon = ikon[t.tipe]
        return (
          <div key={t.id} className={`toast ${t.tipe}`}>
            <Icon size={18} /> {t.teks}
          </div>
        )
      })}
    </div>
  )
}
