import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseSiap = Boolean(url && key)

if (!supabaseSiap) {
  console.warn('[Qasa] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY belum diisi di file .env')
}

export const supabase = createClient(url ?? 'http://localhost', key ?? 'kosong')
