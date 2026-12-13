-- =====================================================================
--  QASA POS — SQL 012: Perbaikan Baca Data Pelanggan
--  Project : QASA POS (Supabase)
--  Masalah : SQL 010 menghapus policy lama "semua" di tabel pelanggan.
--            Policy itu ternyata satu-satunya izin BACA pelanggan, sehingga
--            pelanggan tetap tersimpan tetapi tidak tampil di aplikasi
--            (halaman Pelanggan & pilihan pelanggan di Kasir kosong).
--  Isi     : A. Policy baca pelanggan untuk akun perangkat yang aktif
--               (sama seperti tabel lain: kategori, produk, transaksi, dll.)
--            B. Pastikan tabel yang dibaca aplikasi semuanya punya policy baca
--  Catatan : jalankan setelah 010 (boleh sebelum/sesudah 011).
--            Aman dijalankan ulang. Tidak mengubah atau menghapus data.
--            Penulisan pelanggan tetap hanya lewat simpan_pelanggan/hapus_pelanggan.
--            Setelah dijalankan, cek 008 harus lolos semua (termasuk cek 14).
-- =====================================================================
begin;

-- A. Izin baca pelanggan
drop policy if exists "baca" on public.pelanggan;
create policy "baca" on public.pelanggan for select to authenticated using (public.is_aktif());

-- B. Pengaman: hentikan kalau masih ada tabel yang boleh dibaca aplikasi tapi tanpa policy baca
do $$
declare v text;
begin
  select string_agg(c.relname, ', ') into v
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity
    and has_table_privilege('authenticated', c.oid, 'select')
    and not exists (select 1 from pg_policies p
                    where p.schemaname = 'public' and p.tablename = c.relname and p.cmd in ('SELECT', 'ALL'));
  if v is not null then raise exception 'Tabel tanpa policy baca: %', v; end if;
end $$;

commit;

-- Hasil yang diharapkan: "Success. No rows returned"
