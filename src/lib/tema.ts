/** Tema tampilan (terang/gelap) — disimpan per perangkat. */
export type Tema = 'terang' | 'gelap'
const KUNCI = 'qasa_tema'

export function temaTersimpan(): Tema {
  try {
    const t = localStorage.getItem(KUNCI)
    if (t === 'terang' || t === 'gelap') return t
  } catch { /* localStorage diblokir */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'gelap' : 'terang'
}

export function terapkanTema(t: Tema) {
  document.documentElement.dataset.tema = t
  try { localStorage.setItem(KUNCI, t) } catch { /* abaikan */ }
}
