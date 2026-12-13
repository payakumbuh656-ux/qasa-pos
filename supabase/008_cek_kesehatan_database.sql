-- =====================================================================
--  QASA POS — SQL 008: Cek kesehatan database (hanya membaca, aman)
--  Isi     : memeriksa struktur, keamanan, hak akses, fungsi, dan
--            konsistensi data. Kolom "hasil" harus OK semua (26 cek).
--  Kapan   : setelah menjalankan SQL baru, atau kapan saja.
-- =====================================================================
with t(nama) as (values ('profiles'),('kategori'),('bahan'),('produk'),('resep'),('pelanggan'),('pengaturan'),
                        ('transaksi'),('transaksi_detail'),('bahan_log'),('karyawan'),('karyawan_sesi'),('sesi_kas'),('log_aktivitas')),
f(nama) as (values ('buat_transaksi'),('batalkan_transaksi'),('ubah_stok_bahan'),('laporan'),('is_admin'),('is_aktif'),
                   ('masuk_karyawan'),('buat_pemilik'),('simpan_karyawan'),('hapus_karyawan'),('daftar_karyawan'),('sesi_saya'),
                   ('karyawan_untuk_masuk'),('keluar_karyawan'),('simpan_produk'),('hapus_produk'),('simpan_kategori'),
                   ('hapus_kategori'),('simpan_bahan'),('atur_bahan_aktif'),('simpan_pelanggan'),('hapus_pelanggan'),
                   ('simpan_pengaturan'),('ubah_akun_perangkat'),('buka_kas'),('tutup_kas'),('kas_aktif'),('riwayat_kas'),
                   ('riwayat_aktivitas'))
select * from (
  -- 1. Struktur & keamanan
  select 1 urut, 'Tabel lengkap (14)' cek, case when count(c.relname)=14 then 'OK' else 'KURANG: '||string_agg(t.nama, ', ') filter (where c.relname is null) end hasil
    from t left join pg_class c on c.relname=t.nama and c.relnamespace='public'::regnamespace
  union all select 2, 'RLS aktif di semua tabel', case when bool_and(c.relrowsecurity) then 'OK' else 'MATI di: '||string_agg(c.relname, ', ') filter (where not c.relrowsecurity) end
    from pg_class c join t on t.nama=c.relname where c.relnamespace='public'::regnamespace
  union all select 3, 'Pengunjung (anon) tidak bisa baca tabel', case when count(*)=0 then 'OK' else 'BOCOR: '||string_agg(table_name, ', ') end
    from information_schema.role_table_grants where grantee in ('anon','PUBLIC') and table_schema='public' and privilege_type='SELECT'
  union all select 4, 'Aplikasi tidak bisa menulis langsung ke tabel', case when count(*)=0 then 'OK' else 'TERBUKA: '||string_agg(distinct table_name, ', ') end
    from information_schema.role_table_grants where grantee in ('anon','authenticated','PUBLIC') and table_schema='public' and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')
  union all select 5, 'PIN, sesi, kas & log tidak bisa dibaca langsung', case when not has_table_privilege('authenticated','public.karyawan','select')
      and not has_table_privilege('authenticated','public.karyawan_sesi','select') and not has_table_privilege('authenticated','public.sesi_kas','select')
      and not has_table_privilege('authenticated','public.log_aktivitas','select') then 'OK' else 'BOCOR' end
  union all select 6, 'Fungsi internal terkunci', case when not has_function_privilege('authenticated','public.buat_sesi(bigint)','execute')
      and not has_function_privilege('authenticated','public.karyawan_dari_token(uuid)','execute')
      and not has_function_privilege('authenticated','public.ringkasan_kas(bigint)','execute')
      and not has_function_privilege('anon','public.buat_transaksi(uuid,jsonb,integer,text,integer,bigint,boolean,text,text,text,uuid)','execute') then 'OK' else 'TERBUKA' end
  union all select 7, 'Fungsi aplikasi tersedia (29)', case when count(distinct p.proname)=29 then 'OK' else 'KURANG: '||string_agg(f.nama, ', ') filter (where p.proname is null) end
    from f left join pg_proc p on p.proname=f.nama and p.pronamespace='public'::regnamespace
  union all select 8, 'Tidak ada fungsi versi lama dobel', case when count(*)=0 then 'OK' else 'DOBEL: '||string_agg(proname, ', ') end
    from (select proname from pg_proc where pronamespace='public'::regnamespace group by proname having count(*)>1) x
  union all select 9, 'Log aktivitas terpasang (7 tabel)', case when count(*)=7 then 'OK' else 'ADA '||count(*) end
    from pg_trigger where tgname='catat_aktivitas' and not tgisinternal
  union all select 10, 'Bucket foto produk (maks 2 MB)', case when exists(select 1 from storage.buckets where id='produk' and public and file_size_limit=2097152) then 'OK' else 'CEK' end
  union all select 11, 'Ekstensi pgcrypto (PIN)', case when exists(select 1 from pg_extension where extname='pgcrypto') then 'OK' else 'TIDAK ADA' end
  union all select 12, 'Akun admin aktif', case when exists(select 1 from profiles where role='admin' and aktif) then 'OK' else 'TIDAK ADA' end
  union all select 13, 'Pengaturan toko ada', case when exists(select 1 from pengaturan where id=1) then 'OK' else 'TIDAK ADA' end
  union all select 14, 'Tabel yang dibaca aplikasi punya policy baca', case when count(*)=0 then 'OK' else 'TIDAK BISA DIBACA: '||string_agg(c.relname, ', ') end
    from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and c.relrowsecurity
      and has_table_privilege('authenticated', c.oid, 'select')
      and not exists(select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.relname and p.cmd in ('SELECT','ALL'))
  -- 2. Konsistensi data
  union all select 21, 'Tidak ada stok bahan minus', case when count(*)=0 then 'OK' else 'MINUS: '||string_agg(nama, ', ') end from bahan where stok<0
  union all select 22, 'Semua menu aktif punya resep', case when count(*)=0 then 'OK' else 'TANPA RESEP: '||string_agg(nama, ', ') end
    from produk p where aktif and not exists(select 1 from resep r where r.produk_id=p.id)
  union all select 23, 'Resep tidak memakai bahan nonaktif', case when count(*)=0 then 'OK' else 'CEK: '||string_agg(distinct b.nama, ', ') end
    from resep r join bahan b on b.id=r.bahan_id where not b.aktif
  union all select 24, 'Total = subtotal - diskon + pajak', case when count(*)=0 then 'OK' else 'SALAH: '||count(*) end from transaksi where total <> subtotal-diskon+pajak
  union all select 25, 'Subtotal = jumlah detail', case when count(*)=0 then 'OK' else 'SALAH: '||count(*) end
    from transaksi t where subtotal <> (select coalesce(sum(subtotal),0) from transaksi_detail d where d.transaksi_id=t.id)
  union all select 26, 'Kembalian benar', case when count(*)=0 then 'OK' else 'SALAH: '||count(*) end from transaksi where kembalian <> bayar-total
  union all select 27, 'Transaksi batal sudah mengembalikan bahan', case when count(*)=0 then 'OK' else 'BELUM: '||count(*) end
    from transaksi t where status='batal' and exists(select 1 from bahan_log l where l.transaksi_id=t.id and l.tipe='penjualan')
      and not exists(select 1 from bahan_log l where l.transaksi_id=t.id and l.tipe='batal')
  union all select 28, 'Stok bahan = jumlah riwayatnya', case when count(*)=0 then 'OK' else 'BEDA: '||string_agg(b.nama, ', ') end
    from bahan b where exists(select 1 from bahan_log l where l.bahan_id=b.id)
      and b.stok <> (select l.stok_akhir from bahan_log l where l.bahan_id=b.id order by l.id desc limit 1)
  union all select 29, 'Format nomor transaksi #0001', case when count(*)=0 then 'OK' else 'MASIH LAMA: '||count(*) end from transaksi where no_transaksi !~ '^#[0-9]{4,}$'
  union all select 30, 'Nomor transaksi unik per hari', case when count(*)=0 then 'OK' else 'DOBEL: '||count(*) end
    from (select 1 from transaksi group by tanggal, no_transaksi having count(*)>1) x
  union all select 31, 'Maks 1 kas terbuka per perangkat', case when count(*)=0 then 'OK' else 'DOBEL: '||count(*) end
    from (select 1 from sesi_kas where ditutup_at is null group by perangkat having count(*)>1) x
  union all select 32, 'Selisih kas tertutup benar', case when count(*)=0 then 'OK' else 'SALAH: '||count(*) end
    from sesi_kas where ditutup_at is not null and selisih <> kas_fisik - kas_sistem
) cek order by urut;
