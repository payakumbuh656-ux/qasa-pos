-- =====================================================================
-- QASA POS — SQL 003: Tempat penyimpanan foto produk (Supabase Storage)
-- Jalankan setelah SQL 001 & 002.
-- =====================================================================
insert into storage.buckets (id, name, public)
values ('produk', 'produk', true)
on conflict (id) do nothing;

-- Semua orang boleh melihat foto (bucket publik); hanya admin yang boleh upload/ubah/hapus
create policy "foto_produk_admin_upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'produk' and public.is_admin());
create policy "foto_produk_admin_ubah" on storage.objects
  for update to authenticated using (bucket_id = 'produk' and public.is_admin());
create policy "foto_produk_admin_hapus" on storage.objects
  for delete to authenticated using (bucket_id = 'produk' and public.is_admin());

-- Hasil yang diharapkan: "Success. No rows returned"
-- Cek di menu Storage: muncul bucket "produk" berlabel Public
