-- =====================================================================
-- QASA POS — SQL 004: Dukungan login Google + akun baru perlu persetujuan admin
-- Jalankan setelah 001–003.
-- Akun yang daftar lewat Google otomatis berstatus NONAKTIF (role kasir)
-- sampai admin mengaktifkannya di menu Pengaturan > Pengguna.
-- =====================================================================

-- 1. Akun baru dari Google: nonaktif dulu
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nama, username, aktif)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'nama', split_part(new.email, '@', 1)),
    split_part(new.email, '@', 1) || case
      when exists (select 1 from public.profiles where username = split_part(new.email, '@', 1))
      then '_' || substr(new.id::text, 1, 4) else '' end,
    coalesce(new.raw_app_meta_data->>'provider', 'email') = 'email'
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- 2. Helper: user login & aktif
create or replace function public.is_aktif()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and aktif);
$$;

-- 3. Data hanya bisa dibaca akun AKTIF (profil sendiri tetap bisa dibaca)
drop policy if exists "baca" on public.profiles;
create policy "baca" on public.profiles for select to authenticated using (id = auth.uid() or public.is_aktif());
do $$
declare t text;
begin
  foreach t in array array['kategori','bahan','produk','resep','pelanggan','pengaturan','transaksi','transaksi_detail','bahan_log'] loop
    execute format('drop policy if exists "baca" on public.%I', t);
    execute format('create policy "baca" on public.%I for select to authenticated using (public.is_aktif())', t);
  end loop;
end $$;
drop policy if exists "semua" on public.pelanggan;
create policy "semua" on public.pelanggan for all to authenticated using (public.is_aktif()) with check (public.is_aktif());

-- 4. Fungsi transaksi, stok, dan laporan hanya untuk akun aktif (versi terbaru)
create or replace function public.buat_transaksi(
  p_items        jsonb,                 -- [{"produk_id":1,"qty":2}, ...]
  p_diskon       integer default 0,
  p_metode       text    default 'tunai',
  p_bayar        integer default 0,
  p_pelanggan_id bigint  default null,
  p_pakai_pajak  boolean default null,  -- null = ikut pengaturan
  p_tipe         text    default 'dine_in',
  p_meja         text    default null,
  p_catatan      text    default null
) returns public.transaksi
language plpgsql security definer set search_path = public as $$
declare
  v_item jsonb; v_produk produk; v_qty int;
  v_subtotal int := 0; v_hpp int := 0; v_pajak int := 0; v_total int;
  v_set pengaturan; v_no text; v_trx transaksi; v_kurang record; v_hpp_item int;
begin
  if not exists (select 1 from profiles where id = auth.uid() and aktif) then raise exception 'Akun belum aktif. Hubungi admin.'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Keranjang kosong'; end if;

  -- kebutuhan bahan total dari semua item
  create temp table _butuh on commit drop as
  select r.bahan_id, sum(r.qty * (i->>'qty')::int) as perlu
  from jsonb_array_elements(p_items) i
  join resep r on r.produk_id = (i->>'produk_id')::bigint
  group by r.bahan_id;

  -- kunci baris bahan lalu cek cukup atau tidak
  perform 1 from bahan where id in (select bahan_id from _butuh) for update;
  select b.nama, b.stok, b.satuan, k.perlu into v_kurang
    from _butuh k join bahan b on b.id = k.bahan_id where b.stok < k.perlu limit 1;
  if found then
    raise exception 'Bahan "%" tidak cukup (butuh % %, sisa % %)',
      v_kurang.nama, trim_scale(v_kurang.perlu), v_kurang.satuan, trim_scale(v_kurang.stok), v_kurang.satuan;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'qty')::int;
    if v_qty is null or v_qty <= 0 then raise exception 'Jumlah tidak valid'; end if;
    select * into v_produk from produk where id = (v_item->>'produk_id')::bigint and aktif;
    if not found then raise exception 'Menu tidak ditemukan / nonaktif'; end if;
    v_subtotal := v_subtotal + v_produk.harga * v_qty;
  end loop;

  p_diskon := greatest(0, least(coalesce(p_diskon, 0), v_subtotal));
  select * into v_set from pengaturan where id = 1;
  if coalesce(p_pakai_pajak, v_set.pajak_aktif) then
    v_pajak := round((v_subtotal - p_diskon) * v_set.pajak_persen / 100);
  end if;
  v_total := v_subtotal - p_diskon + v_pajak;
  if p_metode = 'tunai' and coalesce(p_bayar, 0) < v_total then raise exception 'Uang bayar kurang'; end if;
  if p_metode <> 'tunai' then p_bayar := v_total; end if;

  perform pg_advisory_xact_lock(hashtext('qasa_no_trx'));
  select 'TRX-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD') || '-' || lpad((count(*) + 1)::text, 4, '0')
    into v_no from transaksi
   where (created_at at time zone 'Asia/Jakarta')::date = (now() at time zone 'Asia/Jakarta')::date;

  insert into transaksi (no_transaksi, kasir_id, pelanggan_id, tipe_pesanan, meja, catatan,
                         subtotal, diskon, pajak, total, metode_bayar, bayar, kembalian)
  values (v_no, auth.uid(), p_pelanggan_id, coalesce(p_tipe, 'dine_in'), nullif(trim(p_meja), ''), nullif(trim(p_catatan), ''),
          v_subtotal, p_diskon, v_pajak, v_total, p_metode, p_bayar, p_bayar - v_total)
  returning * into v_trx;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'qty')::int;
    select * into v_produk from produk where id = (v_item->>'produk_id')::bigint;
    select coalesce(sum(r.qty * b.harga_satuan), 0)::int * v_qty into v_hpp_item
      from resep r join bahan b on b.id = r.bahan_id where r.produk_id = v_produk.id;
    v_hpp := v_hpp + v_hpp_item;
    insert into transaksi_detail (transaksi_id, produk_id, nama_produk, harga, qty, subtotal, hpp)
    values (v_trx.id, v_produk.id, v_produk.nama, v_produk.harga, v_qty, v_produk.harga * v_qty, v_hpp_item);
  end loop;

  -- potong bahan + catat riwayat
  with upd as (
    update bahan b set stok = b.stok - k.perlu from _butuh k where b.id = k.bahan_id
    returning b.id, k.perlu, b.stok
  )
  insert into bahan_log (bahan_id, tipe, jumlah, stok_akhir, keterangan, transaksi_id, user_id)
  select id, 'penjualan', -perlu, stok, v_no, v_trx.id, auth.uid() from upd;

  update transaksi set hpp = v_hpp where id = v_trx.id returning * into v_trx;
  return v_trx;
end $$;

create or replace function public.ubah_stok_bahan(
  p_bahan_id    bigint,
  p_tipe        text,              -- 'masuk' | 'terbuang' | 'penyesuaian'
  p_qty         numeric,           -- masuk/terbuang: jumlah; penyesuaian: stok hasil hitung fisik
  p_harga_total numeric default 0, -- hanya untuk 'masuk': total uang belanja
  p_keterangan  text default null
) returns public.bahan
language plpgsql security definer set search_path = public as $$
declare v_b bahan; v_selisih numeric;
begin
  if not exists (select 1 from profiles where id = auth.uid() and aktif) then raise exception 'Akun belum aktif. Hubungi admin.'; end if;
  if p_tipe = 'penyesuaian' and not is_admin() then raise exception 'Stok opname hanya untuk admin'; end if;
  if p_qty is null or p_qty < 0 or (p_tipe <> 'penyesuaian' and p_qty = 0) then raise exception 'Jumlah tidak valid'; end if;
  select * into v_b from bahan where id = p_bahan_id for update;
  if not found then raise exception 'Bahan tidak ditemukan'; end if;

  if p_tipe = 'masuk' then
    -- modal rata-rata tertimbang
    if coalesce(p_harga_total, 0) > 0 then
      v_b.harga_satuan := (greatest(v_b.stok, 0) * v_b.harga_satuan + p_harga_total) / (greatest(v_b.stok, 0) + p_qty);
    end if;
    v_selisih := p_qty;
  elsif p_tipe = 'terbuang' then
    v_selisih := -p_qty;
  elsif p_tipe = 'penyesuaian' then
    v_selisih := p_qty - v_b.stok;
  else
    raise exception 'Tipe tidak dikenal';
  end if;

  update bahan set stok = stok + v_selisih, harga_satuan = v_b.harga_satuan where id = p_bahan_id returning * into v_b;
  insert into bahan_log (bahan_id, tipe, jumlah, stok_akhir, keterangan, user_id)
  values (p_bahan_id, p_tipe, v_selisih, v_b.stok, nullif(trim(p_keterangan), ''), auth.uid());
  return v_b;
end $$;

create or replace function public.laporan(p_dari date, p_sampai date)
returns jsonb language sql stable security definer set search_path = public as $$
  with t as (
    select * from transaksi
    where public.is_admin() and status = 'selesai'
      and (created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai
  )
  select jsonb_build_object(
    'penjualan', coalesce((select sum(subtotal - diskon) from t), 0),
    'pajak',     coalesce((select sum(pajak) from t), 0),
    'diskon',    coalesce((select sum(diskon) from t), 0),
    'hpp',       coalesce((select sum(hpp) from t), 0),
    'jumlah',    (select count(*) from t),
    'batal',     (select count(*) from transaksi where status = 'batal'
                    and (created_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai),
    'harian', coalesce((
      select jsonb_agg(jsonb_build_object('tanggal', d::date, 'total', coalesce(x.total, 0), 'jumlah', coalesce(x.jml, 0)) order by d)
      from generate_series(p_dari, p_sampai, interval '1 day') d
      left join (select (created_at at time zone 'Asia/Jakarta')::date tgl, sum(subtotal - diskon) total, count(*) jml
                 from t group by 1) x on x.tgl = d::date), '[]'),
    'terlaris', coalesce((
      select jsonb_agg(row_to_json(z)) from (
        select d.nama_produk as nama, sum(d.qty)::int as qty, sum(d.subtotal)::int as total
        from transaksi_detail d join t on t.id = d.transaksi_id
        group by d.nama_produk order by 2 desc limit 10) z), '[]'),
    'metode', coalesce((
      select jsonb_agg(row_to_json(m)) from (
        select metode_bayar as metode, count(*)::int as jumlah, sum(total)::int as total
        from t group by 1 order by 3 desc) m), '[]')
  );
$$;

-- Hasil yang diharapkan: "Success. No rows returned"
