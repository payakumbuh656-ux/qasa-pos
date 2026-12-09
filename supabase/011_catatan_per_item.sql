-- =====================================================================
--  QASA POS — SQL 011: Catatan per Item
--  Project : QASA POS (Supabase)
--  Isi     : A. Kolom catatan di transaksi_detail (mis. "kurang gula")
--            B. buat_transaksi menyimpan catatan tiap item (maks 120 huruf)
--  Catatan : jalankan setelah 010. Aman dijalankan ulang. Aplikasi versi
--            baru tetap jalan walau 011 belum dijalankan (catatan item
--            hanya belum tersimpan ke database).
--            Setelah dijalankan, cek 008 tetap lolos semua.
-- =====================================================================
begin;

-- A. Kolom catatan per item
alter table public.transaksi_detail add column if not exists catatan text;

do $$ begin
  alter table public.transaksi_detail
    add constraint transaksi_detail_catatan_panjang check (catatan is null or char_length(catatan) <= 120);
exception when duplicate_object then null; end $$;

-- B. buat_transaksi: sama dengan 010, ditambah simpan catatan item
create or replace function public.buat_transaksi(
  p_token        uuid,
  p_items        jsonb,                 -- [{"produk_id":1,"qty":2,"catatan":"kurang gula"}, ...]
  p_diskon       integer default 0,
  p_metode       text    default 'tunai',
  p_bayar        integer default 0,
  p_pelanggan_id bigint  default null,
  p_pakai_pajak  boolean default null,  -- null = ikut pengaturan
  p_tipe         text    default 'dine_in',
  p_meja         text    default null,
  p_catatan      text    default null,
  p_kunci        uuid    default null   -- dibuat aplikasi per checkout: klik dobel/kirim ulang tidak membuat transaksi kedua
) returns public.transaksi
language plpgsql security definer set search_path = public as $$
declare
  k karyawan; v_item jsonb; v_produk produk; v_qty int; v_sesi bigint; v_tgl date;
  v_subtotal int := 0; v_hpp int := 0; v_pajak int := 0; v_total int;
  v_set pengaturan; v_no text; v_trx transaksi; v_kurang record; v_hpp_item int; v_butuh jsonb;
begin
  k := cek_izin(p_token, 'kasir');

  -- 1. anti dobel
  if p_kunci is not null then
    perform pg_advisory_xact_lock(hashtext('qasa_trx_' || p_kunci::text));
    select * into v_trx from transaksi where kunci = p_kunci;
    if found then return v_trx; end if;
  end if;

  -- 2. kas harus dibuka
  select id into v_sesi from sesi_kas where perangkat = auth.uid() and ditutup_at is null;
  if v_sesi is null then raise exception 'Kas belum dibuka. Buka kas dulu sebelum berjualan.'; end if;

  -- 3. validasi isi
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang kosong';
  end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'Maksimal 100 baris menu per transaksi'; end if;
  if coalesce(p_diskon, 0) < 0 then raise exception 'Diskon tidak valid'; end if;
  if coalesce(p_diskon, 0) > 0 and coalesce((k.izin ->> 'diskon')::boolean, false) = false then
    raise exception 'Anda tidak punya izin memberi diskon';
  end if;
  if coalesce(p_metode, '') not in ('tunai', 'kartu', 'qris', 'lainnya') then raise exception 'Metode pembayaran tidak dikenal'; end if;
  if coalesce(p_tipe, 'dine_in') not in ('dine_in', 'take_away') then raise exception 'Tipe pesanan tidak dikenal'; end if;
  if p_pelanggan_id is not null and not exists (select 1 from pelanggan where id = p_pelanggan_id) then
    raise exception 'Pelanggan tidak ditemukan';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::int;
    if v_qty is null or v_qty <= 0 or v_qty > 999 then raise exception 'Jumlah menu harus 1–999'; end if;
    select * into v_produk from produk where id = (v_item ->> 'produk_id')::bigint and aktif;
    if not found then raise exception 'Menu tidak ditemukan / sudah tidak dijual'; end if;
    v_subtotal := v_subtotal + v_produk.harga * v_qty;
  end loop;

  -- 4. kebutuhan bahan {bahan_id: jumlah}; kunci baris bahan berurutan (mencegah deadlock antar kasir)
  select coalesce(jsonb_object_agg(x.bahan_id, x.perlu), '{}') into v_butuh from (
    select r.bahan_id, sum(r.qty * (i ->> 'qty')::int) as perlu
    from jsonb_array_elements(p_items) i
    join resep r on r.produk_id = (i ->> 'produk_id')::bigint
    group by r.bahan_id) x;

  perform 1 from bahan where id in (select key::bigint from jsonb_each_text(v_butuh)) order by id for update;
  select b.nama, b.stok, b.satuan, kb.value::numeric as perlu into v_kurang
    from jsonb_each_text(v_butuh) kb join bahan b on b.id = kb.key::bigint
   where b.stok < kb.value::numeric order by b.nama limit 1;
  if found then
    raise exception 'Bahan "%" tidak cukup (butuh % %, sisa % %)',
      v_kurang.nama, trim_scale(v_kurang.perlu), v_kurang.satuan, trim_scale(v_kurang.stok), v_kurang.satuan;
  end if;

  -- 5. hitung total
  p_diskon := least(coalesce(p_diskon, 0), v_subtotal);
  select * into v_set from pengaturan where id = 1;
  if coalesce(p_pakai_pajak, v_set.pajak_aktif) then
    v_pajak := round((v_subtotal - p_diskon) * v_set.pajak_persen / 100);
  end if;
  v_total := v_subtotal - p_diskon + v_pajak;
  if p_metode = 'tunai' and coalesce(p_bayar, 0) < v_total then raise exception 'Uang bayar kurang'; end if;
  if p_metode <> 'tunai' then p_bayar := v_total; end if;

  -- 6. nomor harian #0001 (dijaga lock + index unik per hari)
  perform pg_advisory_xact_lock(hashtext('qasa_no_trx'));
  v_tgl := (now() at time zone 'Asia/Jakarta')::date;
  select '#' || lpad((count(*) + 1)::text, 4, '0') into v_no from transaksi where tanggal = v_tgl;

  insert into transaksi (no_transaksi, tanggal, kunci, sesi_kas_id, kasir_id, karyawan_id, karyawan_nama,
                         pelanggan_id, tipe_pesanan, meja, catatan,
                         subtotal, diskon, pajak, total, metode_bayar, bayar, kembalian)
  values (v_no, v_tgl, p_kunci, v_sesi, auth.uid(), k.id, k.nama,
          p_pelanggan_id, coalesce(p_tipe, 'dine_in'), nullif(btrim(p_meja), ''), nullif(btrim(p_catatan), ''),
          v_subtotal, p_diskon, v_pajak, v_total, p_metode, p_bayar, p_bayar - v_total)
  returning * into v_trx;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::int;
    select * into v_produk from produk where id = (v_item ->> 'produk_id')::bigint;
    select coalesce(sum(r.qty * b.harga_satuan), 0)::int * v_qty into v_hpp_item
      from resep r join bahan b on b.id = r.bahan_id where r.produk_id = v_produk.id;
    v_hpp := v_hpp + v_hpp_item;
    insert into transaksi_detail (transaksi_id, produk_id, nama_produk, harga, qty, subtotal, hpp, catatan)
    values (v_trx.id, v_produk.id, v_produk.nama, v_produk.harga, v_qty, v_produk.harga * v_qty, v_hpp_item,
            left(nullif(btrim(v_item ->> 'catatan'), ''), 120));
  end loop;

  -- 7. potong bahan + catat riwayat
  with upd as (
    update bahan b set stok = b.stok - kb.value::numeric from jsonb_each_text(v_butuh) kb where b.id = kb.key::bigint
    returning b.id, kb.value::numeric as perlu, b.stok
  )
  insert into bahan_log (bahan_id, tipe, jumlah, stok_akhir, keterangan, transaksi_id, user_id, karyawan_nama)
  select id, 'penjualan', -perlu, stok, v_no, v_trx.id, auth.uid(), k.nama from upd;

  update transaksi set hpp = v_hpp where id = v_trx.id returning * into v_trx;
  return v_trx;
end $$;

commit;
