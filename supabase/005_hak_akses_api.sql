-- =====================================================================
--  QASA POS — SQL 005: Hak akses API (GRANT)
--  Project : QASA POS (Supabase)
--  Isi     : memberi izin aplikasi (Data API) membaca/menulis tabel Qasa.
--            Keamanan baris tetap dijaga oleh RLS (Row Level Security).
--  Alasan  : project Supabase baru tidak otomatis memberi izin ke tabel baru.
--  Status  : SUDAH DIJALANKAN 9 Des 2026 (aman dijalankan ulang).
-- =====================================================================

-- 1. Akses skema
grant usage on schema public to anon, authenticated;

-- 2. Tabel, view & sequence untuk user yang login (dibatasi RLS)
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- 3. Fungsi
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_dari_username(text) to anon;   -- login pakai username

-- 4. Otomatis berlaku untuk tabel/fungsi baru ke depannya
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;
