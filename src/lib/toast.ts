export type TipeToast = 'sukses' | 'error' | 'info'
export interface Toast { id: number; tipe: TipeToast; teks: string }

type Listener = (t: Toast) => void
const listeners = new Set<Listener>()
let n = 0

export function toast(teks: string, tipe: TipeToast = 'sukses') {
  const t = { id: ++n, tipe, teks }
  listeners.forEach((l) => l(t))
}

export function dengarToast(l: Listener) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
