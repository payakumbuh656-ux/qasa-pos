-- =====================================================================
--  QASA POS — SQL 007: Karyawan, PIN & Hak Akses
--  Project : QASA POS (Supabase)
--  Isi     : 1) tabel karyawan (PIN terenkripsi + hak akses per orang)
--            2) sesi karyawan (masuk pakai PIN di perangkat)
--            3) setiap transaksi & perubahan stok mencatat nama karyawan
--            4) nomor transaksi baru: #0001 (reset tiap hari)
--  Catatan : jalankan setelah 000/002/005. Aman dijalankan sekali.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- 1. TABEL KARYAWAN ----------
-- izin: {"kasir","transaksi","diskon","batal","produk","stok","opname","pelanggan","laporan","pengaturan"} -> true/false
create table if not exists public.karyawan (
  id         bigint generated always as identity primary key,
  nama       text not null,
  jabatan    text not null default 'Kasir',
  pin_hash   text not null,
  izin       jsonb not null default '{}'::jsonb,
  aktif      boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.karyawan_sesi (
  token       uuid primary key default gen_random_uuid(),
  karyawan_id bigint not null references public.karyawan(id) on delete cascade,
  dibuat_oleh uuid references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- PIN tidak boleh bisa dibaca dari aplikasi: tabel hanya diakses lewat fungsi
alter table public.karyawan      enable row level security;
alter table public.karyawan_sesi enable row level security;
revoke all on public.karyawan, public.karyawan_sesi from anon, authenticated;

-- ---------- 2. JEJAK KARYAWAN DI TRANSAKSI & STOK ----------
alter table public.transaksi
  add column if not exists karyawan_id     bigint references public.karyawan(id) on delete set null,
  add column if not exists karyawan_nama   text,
  add column if not exists dibatalkan_oleh text;
alter table public.bahan_log add column if not exists karyawan_nama text;

-- nomor transaksi berulang tiap hari (#0001), jadi tidak lagi unik selamanya
alter table public.transaksi drop constraint if exists transaksi_no_transaksi_key;
update public.transaksi set no_transaksi = '#' || right(no_transaksi, 4) where no_transaksi like 'TRX-%';

-- ---------- 3. FUNGSI BANTU ----------
create or replace function public.karyawan_dari_token(p_token uuid)
returns public.karyawan language sql stable security definer set search_path = public as $$
  select k.* from karyawan_sesi s join karyawan k on k.id = s.karyawan_id
  where s.token = p_token and s.dibuat_oleh = auth.uid() and k.aktif
    and s.created_at > now() - interval '16 hours';
$$;

-- Pastikan karyawan yang sedang aktif punya izin tertentu (null = cukup login)
create or replace function public.cek_izin(p_token uuid, p_izin text)
returns public.karyawan language plpgsql stable security definer set search_path = public as $$
declare k karyawan;
begin
  if not public.is_aktif() then raise exception 'Akun perangkat belum aktif'; end if;
  k := karyawan_dari_token(p_token);
  if k.id is null then raise exception 'Sesi karyawan berakhir. Masukkan PIN lagi.'; end if;
  if p_izin is not null and coalesce((k.izin->>p_izin)::boolean, false) = false then
    raise exception 'Anda tidak punya izin %', case p_izin
      when 'kasir' then 'berjualan di kasir' when 'transaksi' then 'melihat transaksi'
      when 'diskon' then 'memberi diskon' when 'batal' then 'membatalkan transaksi'
      when 'produk' then 'mengelola menu' when 'stok' then 'mengubah stok'
      when 'opname' then 'stok opname' when 'pelanggan' then 'mengelola pelanggan'
      when 'laporan' then 'melihat laporan' when 'pengaturan' then 'mengubah pengaturan'
      else p_izin end;
  end if;
  return k;
end $$;

create or replace function public.pin_dipakai(p_pin text, p_kecuali bigint)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from karyawan
                 where aktif and id is distinct from p_kecuali and pin_hash = crypt(p_pin, pin_hash));
$$;

-- ---------- 4. MASUK / KELUAR KARYAWAN ----------
create or replace function public.ada_karyawan()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from karyawan);
$$;

create or replace function public.buat_sesi(p_karyawan bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_token uuid; k karyawan;
begin
  delete from karyawan_sesi where created_at < now() - interval '16 hours';
  insert into karyawan_sesi (karyawan_id, dibuat_oleh) values (p_karyawan, auth.uid()) returning token into v_token;
  select * into k from karyawan where id = p_karyawan;
  return jsonb_build_object('token', v_token, 'id', k.id, 'nama', k.nama, 'jabatan', k.jabatan, 'izin', k.izin);
end $$;
revoke execute on function public.buat_sesi(bigint) from public, anon, authenticated;

-- Pertama kali: buat akun Pemilik (semua izin). Hanya bisa jika belum ada karyawan sama sekali.
create or replace function public.buat_pemilik(p_nama text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_id bigint;
begin
  if not public.is_admin() then raise exception 'Hanya akun admin perangkat yang bisa membuat pemilik'; end if;
  if exists (select 1 from karyawan) then raise exception 'Pemilik sudah dibuat'; end if;
  if p_pin !~ '^[0-9]{4,6}$' then raise exception 'PIN harus 4–6 angka'; end if;
  insert into karyawan (nama, jabatan, pin_hash, izin)
  values (coalesce(nullif(trim(p_nama), ''), 'Pemilik'), 'Pemilik', crypt(p_pin, gen_salt('bf')),
          '{"kasir":true,"transaksi":true,"diskon":true,"batal":true,"produk":true,"stok":true,"opname":true,"pelanggan":true,"laporan":true,"pengaturan":true}')
  returning id into v_id;
  return buat_sesi(v_id);
end $$;

create or replace function public.masuk_karyawan(p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_id bigint;
begin
  if not public.is_aktif() then raise exception 'Akun perangkat belum aktif'; end if;
  select id into v_id from karyawan where aktif and pin_hash = crypt(p_pin, pin_hash) limit 1;
  if v_id is null then raise exception 'PIN salah'; end if;
  return buat_sesi(v_id);
end $$;

create or replace function public.keluar_karyawan(p_token uuid)
returns void language sql security definer set search_path = public as $$
  delete from karyawan_sesi where token = p_token and dibuat_oleh = auth.uid();
$$;

-- ---------- 5. KELOLA KARYAWAN (butuh izin "pengaturan") ----------
create or replace function public.daftar_karyawan(p_token uuid)
returns table (id bigint, nama text, jabatan text, izin jsonb, aktif boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform cek_izin(p_token, 'pengaturan');
  return query select k.id, k.nama, k.jabatan, k.izin, k.aktif, k.created_at from karyawan k order by k.aktif desc, k.id;
end $$;

create or replace function public.simpan_karyawan(
  p_token uuid, p_id bigint, p_nama text, p_jabatan text, p_pin text, p_izin jsonb, p_aktif boolean
) returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare v_saya karyawan; v_id bigint;
begin
  v_saya := cek_izin(p_token, 'pengaturan');
  if coalesce(trim(p_nama), '') = '' then raise exception 'Nama wajib diisi'; end if;
  if p_id is null and coalesce(p_pin, '') = '' then raise exception 'PIN wajib diisi untuk karyawan baru'; end if;
  if coalesce(p_pin, '') <> '' then
    if p_pin !~ '^[0-9]{4,6}$' then raise exception 'PIN harus 4–6 angka'; end if;
    if pin_dipakai(p_pin, p_id) then raise exception 'PIN sudah dipakai karyawan lain'; end if;
  end if;

  if p_id is null then
    insert into karyawan (nama, jabatan, pin_hash, izin, aktif)
    values (trim(p_nama), coalesce(p_jabatan, 'Kasir'), crypt(p_pin, gen_salt('bf')), coalesce(p_izin, '{}'), coalesce(p_aktif, true))
    returning id into v_id;
  else
    if p_id = v_saya.id and (p_aktif = false or coalesce((p_izin->>'pengaturan')::boolean, false) = false) then
      raise exception 'Tidak bisa menonaktifkan atau mencabut izin pengaturan akun Anda sendiri';
    end if;
    update karyawan set nama = trim(p_nama), jabatan = coalesce(p_jabatan, jabatan), izin = coalesce(p_izin, izin),
           aktif = coalesce(p_aktif, aktif),
           pin_hash = case when coalesce(p_pin, '') <> '' then crypt(p_pin, gen_salt('bf')) else pin_hash end
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Karyawan tidak ditemukan'; end if;
    if not p_aktif then delete from karyawan_sesi where karyawan_id = p_id; end if;
  end if;
  return v_id;
end $$;

create or replace function public.hapus_karyawan(p_token uuid, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v_saya karyawan;
begin
  v_saya := cek_izin(p_token, 'pengaturan');
  if p_id = v_saya.id then raise exception 'Tidak bisa menghapus akun Anda sendiri'; end if;
  delete from karyawan where id = p_id;   -- riwayat transaksi tetap menyimpan nama karyawan
end $$;

-- ---------- 6. TRANSAKSI, PEMBATALAN & STOK (versi dengan karyawan) ----------
drop function if exists public.buat_transaksi(jsonb, integer, text, integer, bigint, boolean, text, text, text);
create or replace function public.buat_transaksi(
  p_token        uuid,
  p_items        jsonb,
  p_diskon       integer default 0,
  p_metode       text    default 'tunai',
  p_bayar        integer default 0,
  p_pelanggan_id bigint  default null,
  p_pakai_pajak  boolean default null,
  p_tipe         text    default 'dine_in',
  p_meja         text    default null,
  p_catatan      text    default null
) returns public.transaksi
language plpgsql security definer set search_path = public as $$
declare
  k karyawan; v_item jsonb; v_produk produk; v_qty int;
  v_subtotal int := 0; v_hpp int := 0; v_pajak int := 0; v_total int;
  v_set pengaturan; v_no text; v_trx transaksi; v_kurang record; v_hpp_item int;
begin
  k := cek_izin(p_token, 'kasir');
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Keranjang kosong'; end if;
  if coalesce(p_diskon, 0) > 0 and coalesce((k.izin->>'diskon')::boolean, false) = false then
    raise exception 'Anda tidak punya izin memberi diskon';
  end if;

  create temp table _butuh on commit drop as
  select r.bahan_id, sum(r.qty * (i->>'qty')::int) as perlu
  from jsonb_array_elements(p_items) i
  join resep r on r.produk_id = (i->>'produk_id')::bigint
  group by r.bahan_id;

  perform 1 from bahan where id in (select bahan_id from _butuh) for update;
  select b.nama, b.stok, b.satuan, kb.perlu into v_kurang
    from _butuh kb join bahan b on b.id = kb.bahan_id where b.stok < kb.perlu limit 1;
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

  -- nomor harian: #0001, #0002, ... (mulai lagi dari #0001 setiap hari)
  perform pg_advisory_xact_lock(hashtext('qasa_no_trx'));
  select '#' || lpad((count(*) + 1)::text, 4, '0') into v_no from transaksi
   where (created_at at time zone 'Asia/Jakarta')::date = (now() at time zone 'Asia/Jakarta')::date;

  insert into transaksi (no_transaksi, kasir_id, karyawan_id, karyawan_nama, pelanggan_id, tipe_pesanan, meja, catatan,
                         subtotal, diskon, pajak, total, metode_bayar, bayar, kembalian)
  values (v_no, auth.uid(), k.id, k.nama, p_pelanggan_id, coalesce(p_tipe, 'dine_in'), nullif(trim(p_meja), ''),
          nullif(trim(p_catatan), ''), v_subtotal, p_diskon, v_pajak, v_total, p_metode, p_bayar, p_bayar - v_total)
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

  with upd as (
    update bahan b set stok = b.stok - kb.perlu from _butuh kb where b.id = kb.bahan_id
    returning b.id, kb.perlu, b.stok
  )
  insert into bahan_log (bahan_id, tipe, jumlah, stok_akhir, keterangan, transaksi_id, user_id, karyawan_nama)
  select id, 'penjualan', -perlu, stok, v_no, v_trx.id, auth.uid(), k.nama from upd;

  update transaksi set hpp = v_hpp where id = v_trx.id returning * into v_trx;
  return v_trx;
end $$;

drop function if exists public.batalkan_transaksi(bigint, text);
create or replace function public.batalkan_transaksi(p_token uuid, p_id bigint, p_alasan text)
returns void language plpgsql security definer set search_path = public as $$
declare k karyawan; v_trx transaksi;
begin
  k := cek_izin(p_token, 'batal');
  if coalesce(trim(p_alasan), '') = '' then raise exception 'Alasan pembatalan wajib diisi'; end if;
  select * into v_trx from transaksi where id = p_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan'; end if;
  if v_trx.status = 'batal' then raise exception 'Transaksi sudah dibatalkan'; end if;

  update transaksi set status = 'batal', alasan_batal = p_alasan, dibatalkan_at = now(), dibatalkan_oleh = k.nama
  where id = p_id;

  with kembali as (select bahan_id, -jumlah as qty from bahan_log where transaksi_id = p_id and tipe = 'penjualan'),
  upd as (
    update bahan b set stok = b.stok + kb.qty from kembali kb where b.id = kb.bahan_id returning b.id, kb.qty, b.stok
  )
  insert into bahan_log (bahan_id, tipe, jumlah, stok_akhir, keterangan, transaksi_id, user_id, karyawan_nama)
  select id, 'batal', qty, stok, 'Batal ' || v_trx.no_transaksi, p_id, auth.uid(), k.nama from upd;
end $$;

drop function if exists public.ubah_stok_bahan(bigint, text, numeric, numeric, text);
create or replace function public.ubah_stok_bahan(
  p_token       uuid,
  p_bahan_id    bigint,
  p_tipe        text,              -- 'masuk' | 'terbuang' | 'penyesuaian'
  p_qty         numeric,
  p_harga_total numeric default 0,
  p_keterangan  text default null
) returns public.bahan
language plpgsql security definer set search_path = public as $$
declare k karyawan; v_b bahan; v_selisih numeric;
begin
  k := cek_izin(p_token, case when p_tipe = 'penyesuaian' then 'opname' else 'stok' end);
  if p_qty is null or p_qty < 0 or (p_tipe <> 'penyesuaian' and p_qty = 0) then raise exception 'Jumlah tidak valid'; end if;
  select * into v_b from bahan where id = p_bahan_id for update;
  if not found then raise exception 'Bahan tidak ditemukan'; end if;

  if p_tipe = 'masuk' then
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
  insert into bahan_log (bahan_id, tipe, jumlah, stok_akhir, keterangan, user_id, karyawan_nama)
  values (p_bahan_id, p_tipe, v_selisih, v_b.stok, nullif(trim(p_keterangan), ''), auth.uid(), k.nama);
  return v_b;
end $$;

-- ---------- 7. HAK EKSEKUSI ----------
grant execute on function public.ada_karyawan(), public.buat_pemilik(text, text), public.masuk_karyawan(text),
  public.keluar_karyawan(uuid), public.daftar_karyawan(uuid),
  public.simpan_karyawan(uuid, bigint, text, text, text, jsonb, boolean), public.hapus_karyawan(uuid, bigint),
  public.buat_transaksi(uuid, jsonb, integer, text, integer, bigint, boolean, text, text, text),
  public.batalkan_transaksi(uuid, bigint, text),
  public.ubah_stok_bahan(uuid, bigint, text, numeric, numeric, text)
  to authenticated;
revoke execute on function public.buat_sesi(bigint), public.karyawan_dari_token(uuid), public.pin_dipakai(text, bigint)
  from public, anon, authenticated;

-- Hasil yang diharapkan: "Success. No rows returned"
