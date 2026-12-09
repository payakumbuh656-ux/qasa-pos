import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export default function StatCard({
  icon: Icon, label, nilai, sub, warna = 'biru',
}: { icon: LucideIcon; label: string; nilai: ReactNode; sub?: ReactNode; warna?: 'biru' | 'hijau' | 'oranye' | 'merah' | 'ungu' }) {
  return (
    <div className="stat-card">
      <div className={`stat-ikon ${warna}`}><Icon size={20} /></div>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-nilai">{nilai}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </div>
  )
}
