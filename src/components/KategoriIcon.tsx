import { CupSoda, Cookie, Utensils, Package, type LucideProps } from 'lucide-react'

const peta = { utensils: Utensils, 'cup-soda': CupSoda, cookie: Cookie, package: Package }

export default function KategoriIcon({ nama, ...props }: { nama?: string | null } & LucideProps) {
  const Icon = peta[(nama ?? 'package') as keyof typeof peta] ?? Package
  return <Icon {...props} />
}
