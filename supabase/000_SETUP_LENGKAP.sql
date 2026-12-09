-- =====================================================================
--  QASA POS — SETUP DATABASE LENGKAP (SQL 001 + 003 + 004)
--  Project : QASA POS (Supabase)
--  Isi     : struktur tabel F&B (bahan baku, resep, menu), transaksi,
--            fungsi checkout/stok/laporan, keamanan RLS, data contoh,
--            penyimpanan foto produk, dan dukungan login Google.
--  Status  : SUDAH DIJALANKAN 9 Des 2026.
--  PERINGATAN: menjalankan ulang file ini MENGHAPUS semua data Qasa.
-- =====================================================================

-- #####################################################################
-- BAGIAN A — STRUKTUR DATABASE (SQL 001)
-- #####################################################################
-- ---------- 0. BERSIHKAN (versi lama) ----------
drop view if exists public.produk_stok;
drop table if exists public.bahan_log, public.stok_log, public.transaksi_detail, public.transaksi,
  public.resep, public.produk, public.bahan, public.kategori, public.pelanggan, public.pengaturan,
  public.profiles cascade;
drop trigger if exists on_auth_user_created on auth.users;

-- ---------- 1. PENGGUNA ----------
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  nama       text not null default 'Pengguna',
  username   text unique,
  role       text not null default 'kasir' check (role in ('admin','kasir')),
  aktif      boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nama, username)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'nama', split_part(new.email, '@', 1)),
          split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- isi profil untuk user yang sudah ada sebelum SQL ini dijalankan
insert into public.profiles (id, nama, username)
select id, split_part(email, '@', 1), split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and aktif);
$$;

create or replace function public.email_dari_username(p_username text)
returns text language sql stable security definer set search_path = public as $$
  select u.email from auth.users u join public.profiles p on p.id = u.id
  where lower(p.username) = lower(p_username) and p.aktif limit 1;
$$;

-- ---------- 2. MASTER DATA ----------
create table public.kategori (
  id     bigint generated always as identity primary key,
  nama   text not null,
  ikon   text not null default 'package',
  urutan int not null default 0
);

-- Bahan baku: yang benar-benar disimpan stoknya
create table public.bahan (
  id           bigint generated always as identity primary key,
  nama         text not null,
  satuan       text not null default 'gram',          -- gram, ml, pcs, lembar, ...
  stok         numeric(14,2) not null default 0,
  stok_min     numeric(14,2) not null default 0,      -- batas peringatan "menipis"
  harga_satuan numeric(14,2) not null default 0,      -- modal per satuan (rata-rata)
  aktif        boolean not null default true,
  created_at   timestamptz not null default now()
);

-- Menu yang dijual
create table public.produk (
  id          bigint generated always as identity primary key,
  kategori_id bigint references public.kategori(id) on delete set null,
  sku         text unique,
  nama        text not null,
  harga       integer not null default 0 check (harga >= 0),
  gambar_url  text,
  aktif       boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Resep: 1 porsi menu memakai bahan apa saja dan berapa banyak
create table public.resep (
  produk_id bigint not null references public.produk(id) on delete cascade,
  bahan_id  bigint not null references public.bahan(id) on delete restrict,
  qty       numeric(14,2) not null check (qty > 0),
  primary key (produk_id, bahan_id)
);

-- "Stok" menu = berapa porsi yang masih bisa dibuat dari bahan yang ada
create view public.produk_stok with (security_invoker = true) as
select p.*,
  (select coalesce(sum(r.qty * b.harga_satuan), 0)::int
     from public.resep r join public.bahan b on b.id = r.bahan_id where r.produk_id = p.id) as hpp,
  (select min(floor(b.stok / r.qty))::int
     from public.resep r join public.bahan b on b.id = r.bahan_id where r.produk_id = p.id) as porsi,
  (select count(*)::int from public.resep r where r.produk_id = p.id) as jumlah_bahan
from public.produk p;

create table public.pelanggan (
  id         bigint generated always as identity primary key,
  nama       text not null,
  telepon    text,
  catatan    text,
  created_at timestamptz not null default now()
);

create table public.pengaturan (
  id           int primary key default 1 check (id = 1),
  nama_toko    text not null default 'Toko Sukses Jaya',
  alamat       text,
  telepon      text,
  pajak_persen numeric(5,2) not null default 11,
  pajak_aktif  boolean not null default false,
  footer_struk text default 'Terima kasih atas kunjungan Anda'
);

-- ---------- 3. TRANSAKSI ----------
create table public.transaksi (
  id            bigint generated always as identity primary key,
  no_transaksi  text not null unique,
  kasir_id      uuid not null references public.profiles(id),
  pelanggan_id  bigint references public.pelanggan(id) on delete set null,
  tipe_pesanan  text not null default 'dine_in' check (tipe_pesanan in ('dine_in','take_away')),
  meja          text,
  catatan       text,
  subtotal      integer not null default 0,
  diskon        integer not null default 0,
  pajak         integer not null default 0,
  total         integer not null default 0,
  hpp           integer not null default 0,     -- modal bahan untuk transaksi ini
  metode_bayar  text not null default 'tunai' check (metode_bayar in ('tunai','kartu','qris','lainnya')),
  bayar         integer not null default 0,
  kembalian     integer not null default 0,
  status        text not null default 'selesai' check (status in ('selesai','batal')),
  alasan_batal  text,
  dibatalkan_at timestamptz,
  created_at    timestamptz not null default now()
);

create table public.transaksi_detail (
  id           bigint generated always as identity primary key,
  transaksi_id bigint not null references public.transaksi(id) on delete cascade,
  produk_id    bigint references public.produk(id) on delete set null,
  nama_produk  text not null,
  harga        integer not null,
  qty          integer not null check (qty > 0),
  subtotal     integer not null,
  hpp          integer not null default 0
);

-- Riwayat keluar-masuk bahan
create table public.bahan_log (
  id           bigint generated always as identity primary key,
  bahan_id     bigint not null references public.bahan(id) on delete cascade,
  tipe         text not null check (tipe in ('masuk','penyesuaian','terbuang','penjualan','batal')),
  jumlah       numeric(14,2) not null,          -- + bertambah, - berkurang
  stok_akhir   numeric(14,2) not null,
  keterangan   text,
  transaksi_id bigint references public.transaksi(id) on delete set null,
  user_id      uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

-- ---------- 4. FUNGSI ----------

-- 4a. Checkout: simpan transaksi + potong bahan sesuai resep (semua atau tidak sama sekali)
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

-- 4b. Batalkan transaksi (admin): status batal + bahan dikembalikan
create or replace function public.batalkan_transaksi(p_id bigint, p_alasan text)
returns void language plpgsql security definer set search_path = public as $$
declare v_trx transaksi;
begin
  if not is_admin() then raise exception 'Hanya admin yang bisa membatalkan transaksi'; end if;
  if coalesce(trim(p_alasan), '') = '' then raise exception 'Alasan pembatalan wajib diisi'; end if;
  select * into v_trx from transaksi where id = p_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan'; end if;
  if v_trx.status = 'batal' then raise exception 'Transaksi sudah dibatalkan'; end if;

  update transaksi set status = 'batal', alasan_batal = p_alasan, dibatalkan_at = now() where id = p_id;

  with kembali as (select bahan_id, -jumlah as qty from bahan_log where transaksi_id = p_id and tipe = 'penjualan'),
  upd as (
    update bahan b set stok = b.stok + k.qty from kembali k where b.id = k.bahan_id returning b.id, k.qty, b.stok
  )
  insert into bahan_log (bahan_id, tipe, jumlah, stok_akhir, keterangan, transaksi_id, user_id)
  select id, 'batal', qty, stok, 'Batal ' || v_trx.no_transaksi, p_id, auth.uid() from upd;
end $$;

-- 4c. Ubah stok bahan: masuk (belanja), terbuang, penyesuaian (stok opname)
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

-- 4d. Laporan ringkas dalam rentang tanggal (WIB)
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

-- ---------- 5. KEAMANAN (Row Level Security) ----------
alter table public.profiles         enable row level security;
alter table public.kategori         enable row level security;
alter table public.bahan            enable row level security;
alter table public.produk           enable row level security;
alter table public.resep            enable row level security;
alter table public.pelanggan        enable row level security;
alter table public.pengaturan       enable row level security;
alter table public.transaksi        enable row level security;
alter table public.transaksi_detail enable row level security;
alter table public.bahan_log        enable row level security;

-- semua user login boleh membaca
create policy "baca" on public.profiles         for select to authenticated using (true);
create policy "baca" on public.kategori         for select to authenticated using (true);
create policy "baca" on public.bahan            for select to authenticated using (true);
create policy "baca" on public.produk           for select to authenticated using (true);
create policy "baca" on public.resep            for select to authenticated using (true);
create policy "baca" on public.pelanggan        for select to authenticated using (true);
create policy "baca" on public.pengaturan       for select to authenticated using (true);
create policy "baca" on public.transaksi        for select to authenticated using (true);
create policy "baca" on public.transaksi_detail for select to authenticated using (true);
create policy "baca" on public.bahan_log        for select to authenticated using (true);

-- hanya admin yang mengubah master data
create policy "admin" on public.kategori   for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin" on public.bahan      for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin" on public.produk     for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin" on public.resep      for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin" on public.pengaturan for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin" on public.profiles   for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- kasir & admin boleh mengelola pelanggan
create policy "semua" on public.pelanggan for all to authenticated using (true) with check (true);
-- transaksi & stok bahan hanya berubah lewat fungsi di atas

-- ---------- 6. DATA AWAL (contoh F&B, sesuai mockup) ----------
insert into public.pengaturan (id) values (1);

insert into public.kategori (nama, ikon, urutan) values
  ('Makanan', 'utensils', 1), ('Minuman', 'cup-soda', 2), ('Snack', 'cookie', 3);

insert into public.bahan (nama, satuan, stok, stok_min, harga_satuan) values
  ('Beras',              'gram',   10000, 2000,  14),   -- 1
  ('Telur',              'pcs',       60,   12, 2000),  -- 2
  ('Mie kering',         'gram',    5000, 1000,  30),   -- 3
  ('Ayam fillet',        'gram',    4000, 1000,  60),   -- 4
  ('Minyak goreng',      'ml',      5000, 1000,  18),   -- 5
  ('Bumbu racik',        'gram',    2000,  300,  40),   -- 6
  ('Sambal',             'gram',    1500,  300,  35),   -- 7
  ('Tepung bumbu',       'gram',    3000,  500,  20),   -- 8
  ('Teh celup',          'pcs',      100,   20,  400),  -- 9
  ('Gula pasir',         'gram',    5000, 1000,  16),   -- 10
  ('Es batu',            'gram',   20000, 3000,   1),   -- 11
  ('Jeruk peras',        'pcs',       80,   20, 1500),  -- 12
  ('Kentang beku',       'gram',    5000, 1000,  35),   -- 13
  ('Roti tawar',         'lembar',    60,   12,  800),  -- 14
  ('Mentega',            'gram',    1000,  200,  60),   -- 15
  ('Selai cokelat',      'gram',    1000,  200,  70);   -- 16

insert into public.produk (kategori_id, sku, nama, harga) values
  (1, 'MKN-001', 'Nasi Goreng',    18000),  -- 1
  (1, 'MKN-002', 'Mie Goreng',     16000),  -- 2
  (1, 'MKN-003', 'Ayam Geprek',    20000),  -- 3
  (2, 'MNM-001', 'Es Teh',          5000),  -- 4
  (2, 'MNM-002', 'Es Jeruk',        7000),  -- 5
  (2, 'MNM-003', 'Teh Hangat',      4000),  -- 6
  (3, 'SNK-001', 'Kentang Goreng', 12000),  -- 7
  (3, 'SNK-002', 'Roti Bakar',     14000);  -- 8

insert into public.resep (produk_id, bahan_id, qty) values
  (1,1,200),(1,2,1),(1,5,15),(1,6,15),                 -- Nasi Goreng
  (2,3,100),(2,2,1),(2,5,15),(2,6,15),                 -- Mie Goreng
  (3,1,200),(3,4,150),(3,8,40),(3,5,50),(3,7,30),      -- Ayam Geprek
  (4,9,1),(4,10,20),(4,11,150),                        -- Es Teh
  (5,12,2),(5,10,20),(5,11,150),                       -- Es Jeruk
  (6,9,1),(6,10,15),                                   -- Teh Hangat
  (7,13,150),(7,5,40),                                 -- Kentang Goreng
  (8,14,2),(8,15,10),(8,16,20);                        -- Roti Bakar

-- #####################################################################
-- BAGIAN B — PENYIMPANAN FOTO PRODUK (SQL 003)
-- #####################################################################
drop policy if exists "foto_produk_admin_upload" on storage.objects;
drop policy if exists "foto_produk_admin_ubah" on storage.objects;
drop policy if exists "foto_produk_admin_hapus" on storage.objects;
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

-- #####################################################################
-- BAGIAN C — LOGIN GOOGLE & PERSETUJUAN AKUN (SQL 004)
-- #####################################################################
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
