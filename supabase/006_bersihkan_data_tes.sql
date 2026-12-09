-- =====================================================================
--  QASA POS — SQL 006: Bersihkan data tes
--  Project : QASA POS (Supabase)
--  Isi     : menghapus semua transaksi, sesi kas, riwayat stok,
--            pelanggan, log aktivitas, dan bahan "(Tes)", lalu
--            mengembalikan stok & modal bahan ke nilai awal.
--            Menu, resep, kategori, pengaturan toko, karyawan,
--            dan akun pengguna TIDAK disentuh.
--  Kapan   : sebelum presentasi / sebelum dipakai sungguhan.
-- =====================================================================

begin;

-- 1. Hapus transaksi (detail ikut terhapus), sesi kas & riwayat stok
delete from public.bahan_log;
delete from public.transaksi;
delete from public.sesi_kas;

-- 2. Hapus pelanggan
delete from public.pelanggan;

-- 3. Hapus bahan percobaan yang tidak dipakai resep
delete from public.bahan b
where b.nama ilike '%(tes)%'
  and not exists (select 1 from public.resep r where r.bahan_id = b.id);

-- 4. Kembalikan stok & modal bahan ke nilai awal
update public.bahan b set stok = v.stok, harga_satuan = v.harga, aktif = true
from (values
  ('Beras', 10000, 14), ('Telur', 60, 2000), ('Mie kering', 5000, 30),
  ('Ayam fillet', 4000, 60), ('Minyak goreng', 5000, 18), ('Bumbu racik', 2000, 40),
  ('Sambal', 1500, 35), ('Tepung bumbu', 3000, 20), ('Teh celup', 100, 400),
  ('Gula pasir', 5000, 16), ('Es batu', 20000, 1), ('Jeruk peras', 80, 1500),
  ('Kentang beku', 5000, 35), ('Roti tawar', 60, 800), ('Mentega', 1000, 60),
  ('Selai cokelat', 1000, 70)
) as v(nama, stok, harga)
where b.nama = v.nama;

-- 5. Log aktivitas dikosongkan terakhir (langkah di atas ikut tercatat)
delete from public.log_aktivitas;

commit;

-- 6. Cek hasil
select
  (select count(*) from public.transaksi) as transaksi,
  (select count(*) from public.sesi_kas)  as sesi_kas,
  (select count(*) from public.pelanggan) as pelanggan,
  (select count(*) from public.bahan_log) as riwayat_stok,
  (select count(*) from public.bahan)     as bahan,
  (select count(*) from public.produk)    as menu;
