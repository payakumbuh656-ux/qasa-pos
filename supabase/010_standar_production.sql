-- =====================================================================
--  QASA POS — SQL 010: Standar Production
--  Project : QASA POS (Supabase)
--  Isi     : A. Kolom & tabel baru (sesi kas, log aktivitas, kunci PIN)
--            B. Aturan data (constraint): data tidak bisa rusak/minus
--            C. Index: tetap cepat walau transaksi sudah puluhan ribu
--            D. Log aktivitas otomatis: siapa mengubah apa, kapan
--            E. Login karyawan: PIN dikunci 5 menit setelah 5x salah
--            F. Sesi kas: buka laci (modal awal) & tutup laci (selisih)
--            G. Transaksi: anti dobel, wajib kas dibuka, nomor unik/hari
--            H. Master data hanya lewat fungsi + izin karyawan
--            I. Laporan, riwayat kas, riwayat aktivitas
--            J. Hak akses: tabel hanya bisa DIBACA aplikasi
--  Catatan : jalankan setelah 009. Satu transaksi: kalau ada langkah
--            yang gagal, tidak ada yang berubah sama sekali.
-- =====================================================================
begin;

-- =====================================================================
-- A. KOLOM & TABEL BARU
-- =====================================================================

-- A1. Transaksi: tanggal (WIB), kunci anti-dobel, sesi kas
alter table public.transaksi
  add column if not exists tanggal           date,
  add column if not exists kunci             uuid,
  add column if not exists sesi_kas_id       bigint,
  add column if not exists batal_sesi_kas_id bigint;
update public.transaksi set tanggal = (created_at at time zone 'Asia/Jakarta')::date where tanggal is null;
alter table public.transaksi
  alter column tanggal set default ((now() at time zone 'Asia/Jakarta')::date),
  alter column tanggal set not null;

-- A2. Karyawan: penghitung PIN salah
alter table public.karyawan
  add column if not exists gagal_pin       int not null default 0,
  add column if not exists terkunci_sampai timestamptz;

-- A3. Sesi kas (laci uang per perangkat)
create table if not exists public.sesi_kas (
  id           bigint generated always as identity primary key,
  perangkat    uuid not null references auth.users(id) on delete cascade,
  dibuka_oleh  text not null,
  dibuka_at    timestamptz not null default now(),
  modal_awal   integer not null check (modal_awal >= 0),
  ditutup_oleh text,
  ditutup_at   timestamptz,
  kas_sistem   integer,
  kas_fisik    integer check (kas_fisik >= 0),
  selisih      integer,
  catatan      text,
  constraint sesi_kas_tutup_lengkap check ((ditutup_at is null) = (kas_fisik is null))
);
create unique index if not exists sesi_kas_satu_terbuka on public.sesi_kas (perangkat) where ditutup_at is null;
alter table public.sesi_kas enable row level security;

alter table public.transaksi drop constraint if exists transaksi_sesi_kas_fk;
alter table public.transaksi add constraint transaksi_sesi_kas_fk
  foreign key (sesi_kas_id) references public.sesi_kas(id) on delete set null;
alter table public.transaksi drop constraint if exists transaksi_batal_sesi_kas_fk;
alter table public.transaksi add constraint transaksi_batal_sesi_kas_fk
  foreign key (batal_sesi_kas_id) references public.sesi_kas(id) on delete set null;

-- A4. Log aktivitas
create table if not exists public.log_aktivitas (
  id        bigint generated always as identity primary key,
  waktu     timestamptz not null default now(),
  oleh      text not null default 'Sistem',
  tabel     text not null,
  aksi      text not null,
  data_id   text,
  nama      text,
  perubahan jsonb
);
alter table public.log_aktivitas enable row level security;

-- =====================================================================
-- B. ATURAN DATA (CONSTRAINT)
-- =====================================================================
alter table public.bahan drop constraint if exists bahan_nama_isi;
alter table public.bahan add constraint bahan_nama_isi check (btrim(nama) <> '' and btrim(satuan) <> '');
alter table public.bahan drop constraint if exists bahan_angka_cek;
alter table public.bahan add constraint bahan_angka_cek check (stok >= 0 and stok_min >= 0 and harga_satuan >= 0);

alter table public.produk drop constraint if exists produk_nama_isi;
alter table public.produk add constraint produk_nama_isi check (btrim(nama) <> '');
alter table public.kategori drop constraint if exists kategori_nama_isi;
alter table public.kategori add constraint kategori_nama_isi check (btrim(nama) <> '');
alter table public.pelanggan drop constraint if exists pelanggan_nama_isi;
alter table public.pelanggan add constraint pelanggan_nama_isi check (btrim(nama) <> '');
alter table public.karyawan drop constraint if exists karyawan_nama_isi;
alter table public.karyawan add constraint karyawan_nama_isi check (btrim(nama) <> '');
alter table public.pengaturan drop constraint if exists pengaturan_cek;
alter table public.pengaturan add constraint pengaturan_cek check (btrim(nama_toko) <> '' and pajak_persen between 0 and 100);

alter table public.transaksi drop constraint if exists transaksi_angka_cek;
alter table public.transaksi add constraint transaksi_angka_cek check (
  subtotal >= 0 and diskon between 0 and subtotal and pajak >= 0 and hpp >= 0
  and total = subtotal - diskon + pajak and bayar >= total and kembalian = bayar - total);
alter table public.transaksi_detail drop constraint if exists transaksi_detail_cek;
alter table public.transaksi_detail add constraint transaksi_detail_cek check (harga >= 0 and hpp >= 0 and subtotal = harga * qty);

-- nomor transaksi unik per hari, kunci anti-dobel unik, nama kategori unik
create unique index if not exists transaksi_no_per_hari on public.transaksi (tanggal, no_transaksi);
create unique index if not exists transaksi_kunci_unik  on public.transaksi (kunci) where kunci is not null;
create unique index if not exists kategori_nama_unik    on public.kategori (lower(btrim(nama)));

-- =====================================================================
-- C. INDEX
-- =====================================================================
create index if not exists transaksi_created_idx      on public.transaksi (created_at desc);
create index if not exists transaksi_sesi_idx         on public.transaksi (sesi_kas_id);
create index if not exists transaksi_batal_sesi_idx   on public.transaksi (batal_sesi_kas_id);
create index if not exists transaksi_pelanggan_idx    on public.transaksi (pelanggan_id);
create index if not exists transaksi_karyawan_idx     on public.transaksi (karyawan_id);
create index if not exists transaksi_detail_trx_idx   on public.transaksi_detail (transaksi_id);
create index if not exists transaksi_detail_prod_idx  on public.transaksi_detail (produk_id);
create index if not exists bahan_log_bahan_idx        on public.bahan_log (bahan_id, created_at desc);
create index if not exists bahan_log_trx_idx          on public.bahan_log (transaksi_id);
create index if not exists bahan_log_created_idx      on public.bahan_log (created_at desc);
create index if not exists resep_bahan_idx            on public.resep (bahan_id);
create index if not exists produk_kategori_idx        on public.produk (kategori_id);
create index if not exists karyawan_sesi_karyawan_idx on public.karyawan_sesi (karyawan_id);
create index if not exists karyawan_sesi_perangkat_idx on public.karyawan_sesi (dibuat_oleh);
create index if not exists log_aktivitas_waktu_idx    on public.log_aktivitas (waktu desc);
create index if not exists sesi_kas_dibuka_idx        on public.sesi_kas (dibuka_at desc);

-- =====================================================================
-- D. LOG AKTIVITAS OTOMATIS
-- =====================================================================
create or replace function public.catat_aktivitas()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_abaikan text[] := array['created_at', 'pin_hash', 'gagal_pin', 'terkunci_sampai'];
  v_lama jsonb; v_baru jsonb; v_ubah jsonb;
begin
  if tg_op <> 'INSERT' then v_lama := to_jsonb(old) - v_abaikan; end if;
  if tg_op <> 'DELETE' then v_baru := to_jsonb(new) - v_abaikan; end if;

  -- stok bahan sudah tercatat lengkap di bahan_log
  if tg_table_name = 'bahan' then
    v_lama := v_lama - 'stok'; v_baru := v_baru - 'stok';
    if current_setting('qasa.ubah_stok', true) = '1' then
      v_lama := v_lama - 'harga_satuan'; v_baru := v_baru - 'harga_satuan';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(b.key, jsonb_build_object('dari', v_lama -> b.key, 'ke', b.value))
      into v_ubah from jsonb_each(v_baru) b where b.value is distinct from v_lama -> b.key;
    if tg_table_name = 'karyawan' and (to_jsonb(old) ->> 'pin_hash') is distinct from (to_jsonb(new) ->> 'pin_hash') then
      v_ubah := coalesce(v_ubah, '{}') || '{"pin": {"dari": "lama", "ke": "diganti"}}';
    end if;
    if v_ubah is null then return null; end if;   -- tidak ada yang berubah
  end if;

  insert into log_aktivitas (oleh, tabel, aksi, data_id, nama, perubahan)
  values (
    coalesce(nullif(current_setting('qasa.oleh', true), ''), 'Sistem'),
    tg_table_name,
    case tg_op when 'INSERT' then 'tambah' when 'UPDATE' then 'ubah' else 'hapus' end,
    coalesce(v_baru ->> 'id', v_lama ->> 'id'),
    coalesce(v_baru ->> 'nama', v_lama ->> 'nama', v_baru ->> 'nama_toko'),
    case tg_op when 'UPDATE' then v_ubah when 'INSERT' then v_baru else v_lama end
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['kategori', 'produk', 'bahan', 'pelanggan', 'pengaturan', 'karyawan', 'profiles'] loop
    execute format('drop trigger if exists catat_aktivitas on public.%I', t);
    execute format('create trigger catat_aktivitas after insert or update or delete on public.%I
                    for each row execute function public.catat_aktivitas()', t);
  end loop;
end $$;

-- catatan manual (masuk, batal, kas, resep, dll.)
create or replace function public.tulis_log(p_tabel text, p_aksi text, p_id text, p_nama text, p_perubahan jsonb default null)
returns void language sql security definer set search_path = public as $$
  insert into log_aktivitas (oleh, tabel, aksi, data_id, nama, perubahan)
  values (coalesce(nullif(current_setting('qasa.oleh', true), ''), 'Sistem'), p_tabel, p_aksi, p_id, p_nama, p_perubahan);
$$;

-- =====================================================================
-- E. KARYAWAN: IZIN, SESI, LOGIN DENGAN KUNCI PIN
-- =====================================================================
drop function if exists public.pin_dipakai(text, bigint);

-- Cek izin + tandai siapa pelakunya (dipakai log aktivitas)
create or replace function public.cek_izin(p_token uuid, p_izin text)
returns public.karyawan language plpgsql security definer set search_path = public as $$
declare k karyawan;
begin
  if not public.is_aktif() then raise exception 'Akun perangkat belum aktif'; end if;
  k := karyawan_dari_token(p_token);
  if k.id is null then raise exception 'Sesi karyawan berakhir. Masukkan PIN lagi.'; end if;
  if p_izin is not null and coalesce((k.izin ->> p_izin)::boolean, false) = false then
    raise exception 'Anda tidak punya izin %', case p_izin
      when 'kasir' then 'berjualan di kasir' when 'transaksi' then 'melihat transaksi'
      when 'diskon' then 'memberi diskon' when 'batal' then 'membatalkan transaksi'
      when 'produk' then 'mengelola menu' when 'stok' then 'mengubah stok'
      when 'opname' then 'stok opname' when 'pelanggan' then 'mengelola pelanggan'
      when 'laporan' then 'melihat laporan' when 'pengaturan' then 'mengubah pengaturan'
      else p_izin end;
  end if;
  perform set_config('qasa.oleh', k.nama, true);
  return k;
end $$;

-- Data sesi terbaru (izin bisa berubah saat karyawan sedang login)
create or replace function public.sesi_saya(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k karyawan;
begin
  k := cek_izin(p_token, null);
  return jsonb_build_object('token', p_token, 'id', k.id, 'nama', k.nama, 'jabatan', k.jabatan, 'izin', k.izin);
end $$;

-- Hanya simpan kunci izin yang dikenal, nilainya true/false
create or replace function public.bersihkan_izin(p_izin jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(e.key, coalesce((e.value #>> '{}')::boolean, false)), '{}')
  from jsonb_each(coalesce(p_izin, '{}')) e
  where e.key in ('kasir','transaksi','diskon','batal','produk','stok','opname','pelanggan','laporan','pengaturan');
$$;

create or replace function public.buat_pemilik(p_nama text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_id bigint;
begin
  if not public.is_admin() then raise exception 'Hanya akun admin perangkat yang bisa membuat pemilik'; end if;
  perform pg_advisory_xact_lock(hashtext('qasa_buat_pemilik'));
  if exists (select 1 from karyawan) then raise exception 'Pemilik sudah dibuat'; end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4,6}$' then raise exception 'PIN harus 4–6 angka'; end if;
  insert into karyawan (nama, jabatan, pin_hash, izin)
  values (coalesce(nullif(btrim(p_nama), ''), 'Pemilik'), 'Pemilik', crypt(p_pin, gen_salt('bf')),
          '{"kasir":true,"transaksi":true,"diskon":true,"batal":true,"produk":true,"stok":true,"opname":true,"pelanggan":true,"laporan":true,"pengaturan":true}')
  returning id into v_id;
  return buat_sesi(v_id);
end $$;

-- Masuk: mengembalikan {"error": "..."} kalau gagal, supaya hitungan PIN salah tetap tersimpan
create or replace function public.masuk_karyawan(p_id bigint, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare k karyawan; v_sisa int;
begin
  if not public.is_aktif() then raise exception 'Akun perangkat belum aktif'; end if;
  select * into k from karyawan where id = p_id and aktif for update;
  if not found then return jsonb_build_object('error', 'Karyawan tidak ditemukan atau sudah nonaktif'); end if;

  if k.terkunci_sampai > now() then
    return jsonb_build_object('error', format('PIN %s terkunci karena salah 5 kali. Coba lagi %s menit lagi.',
      k.nama, ceil(extract(epoch from k.terkunci_sampai - now()) / 60)));
  end if;

  if k.pin_hash <> crypt(coalesce(p_pin, ''), k.pin_hash) then
    perform pg_sleep(0.5);
    if k.gagal_pin + 1 >= 5 then
      update karyawan set gagal_pin = 0, terkunci_sampai = now() + interval '5 minutes' where id = p_id;
      perform set_config('qasa.oleh', k.nama, true);
      perform tulis_log('karyawan', 'pin_dikunci', k.id::text, k.nama);
      return jsonb_build_object('error', 'PIN salah 5 kali. PIN ' || k.nama || ' dikunci 5 menit.');
    end if;
    update karyawan set gagal_pin = gagal_pin + 1 where id = p_id;
    v_sisa := 5 - (k.gagal_pin + 1);
    return jsonb_build_object('error', format('PIN salah. Sisa %s percobaan.', v_sisa));
  end if;

  update karyawan set gagal_pin = 0, terkunci_sampai = null where id = p_id and (gagal_pin <> 0 or terkunci_sampai is not null);
  perform set_config('qasa.oleh', k.nama, true);
  perform tulis_log('karyawan', 'masuk', k.id::text, k.nama);
  return buat_sesi(p_id);
end $$;

create or replace function public.simpan_karyawan(
  p_token uuid, p_id bigint, p_nama text, p_jabatan text, p_pin text, p_izin jsonb, p_aktif boolean
) returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare v_saya karyawan; v_id bigint; v_izin jsonb := bersihkan_izin(p_izin);
begin
  v_saya := cek_izin(p_token, 'pengaturan');
  if coalesce(btrim(p_nama), '') = '' then raise exception 'Nama wajib diisi'; end if;
  if length(btrim(p_nama)) > 60 then raise exception 'Nama maksimal 60 huruf'; end if;
  if p_id is null and coalesce(p_pin, '') = '' then raise exception 'PIN wajib diisi untuk karyawan baru'; end if;
  if coalesce(p_pin, '') <> '' and p_pin !~ '^[0-9]{4,6}$' then raise exception 'PIN harus 4–6 angka'; end if;

  if p_id is null then
    insert into karyawan (nama, jabatan, pin_hash, izin, aktif)
    values (btrim(p_nama), coalesce(nullif(btrim(p_jabatan), ''), 'Kasir'), crypt(p_pin, gen_salt('bf')), v_izin, coalesce(p_aktif, true))
    returning id into v_id;
  else
    if p_id = v_saya.id and (p_aktif = false or coalesce((v_izin ->> 'pengaturan')::boolean, false) = false) then
      raise exception 'Tidak bisa menonaktifkan atau mencabut izin pengaturan akun Anda sendiri';
    end if;
    update karyawan set
      nama = btrim(p_nama), jabatan = coalesce(nullif(btrim(p_jabatan), ''), jabatan),
      izin = case when p_izin is null then izin else v_izin end, aktif = coalesce(p_aktif, aktif),
      pin_hash        = case when coalesce(p_pin, '') <> '' then crypt(p_pin, gen_salt('bf')) else pin_hash end,
      gagal_pin       = case when coalesce(p_pin, '') <> '' then 0 else gagal_pin end,
      terkunci_sampai = case when coalesce(p_pin, '') <> '' then null else terkunci_sampai end
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Karyawan tidak ditemukan'; end if;
    if p_aktif = false then delete from karyawan_sesi where karyawan_id = p_id; end if;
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
  if not found then raise exception 'Karyawan tidak ditemukan'; end if;
end $$;

-- =====================================================================
-- F. SESI KAS (LACI UANG)
-- =====================================================================
create or replace function public.ringkasan_kas(p_id bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'dibuka_oleh', s.dibuka_oleh, 'dibuka_at', s.dibuka_at, 'modal_awal', s.modal_awal,
    'ditutup_oleh', s.ditutup_oleh, 'ditutup_at', s.ditutup_at, 'kas_fisik', s.kas_fisik,
    'selisih', s.selisih, 'catatan', s.catatan,
    'penjualan_tunai', x.tunai, 'pengembalian_tunai', x.kembali, 'non_tunai', x.non_tunai,
    'jumlah_transaksi', x.jumlah,
    'kas_seharusnya', coalesce(s.kas_sistem, s.modal_awal + x.tunai - x.kembali))
  from sesi_kas s
  cross join lateral (
    select
      coalesce((select sum(total) from transaksi where sesi_kas_id = s.id and metode_bayar = 'tunai'), 0)::int as tunai,
      coalesce((select sum(total) from transaksi where batal_sesi_kas_id = s.id and metode_bayar = 'tunai'), 0)::int as kembali,
      coalesce((select sum(total) from transaksi where sesi_kas_id = s.id and metode_bayar <> 'tunai' and status = 'selesai'), 0)::int as non_tunai,
      (select count(*) from transaksi where sesi_kas_id = s.id and status = 'selesai')::int as jumlah
  ) x
  where s.id = p_id;
$$;

create or replace function public.kas_aktif(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform cek_izin(p_token, null);
  select id into v_id from sesi_kas where perangkat = auth.uid() and ditutup_at is null;
  if v_id is null then return null; end if;
  return ringkasan_kas(v_id);
end $$;

create or replace function public.buka_kas(p_token uuid, p_modal integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k karyawan; v_id bigint;
begin
  k := cek_izin(p_token, 'kasir');
  if p_modal is null or p_modal < 0 then raise exception 'Modal awal tidak valid'; end if;
  if p_modal > 100000000 then raise exception 'Modal awal terlalu besar'; end if;
  perform pg_advisory_xact_lock(hashtext('qasa_kas_' || auth.uid()::text));
  if exists (select 1 from sesi_kas where perangkat = auth.uid() and ditutup_at is null) then
    raise exception 'Kas di perangkat ini sudah dibuka';
  end if;
  insert into sesi_kas (perangkat, dibuka_oleh, modal_awal) values (auth.uid(), k.nama, p_modal) returning id into v_id;
  perform tulis_log('sesi_kas', 'buka_kas', v_id::text, 'Kas #' || v_id, jsonb_build_object('modal_awal', p_modal));
  return ringkasan_kas(v_id);
end $$;

create or replace function public.tutup_kas(p_token uuid, p_kas_fisik integer, p_catatan text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k karyawan; v_id bigint; v_r jsonb; v_seharusnya int;
begin
  k := cek_izin(p_token, 'kasir');
  if p_kas_fisik is null or p_kas_fisik < 0 then raise exception 'Isi jumlah uang di laci'; end if;
  select id into v_id from sesi_kas where perangkat = auth.uid() and ditutup_at is null for update;
  if v_id is null then raise exception 'Tidak ada kas yang sedang dibuka di perangkat ini'; end if;
  v_r := ringkasan_kas(v_id);
  v_seharusnya := (v_r ->> 'kas_seharusnya')::int;
  if p_kas_fisik <> v_seharusnya and coalesce(btrim(p_catatan), '') = '' then
    raise exception 'Ada selisih kas. Tulis catatan penyebabnya sebelum menutup kas.';
  end if;
  update sesi_kas set ditutup_oleh = k.nama, ditutup_at = now(), kas_sistem = v_seharusnya,
         kas_fisik = p_kas_fisik, selisih = p_kas_fisik - v_seharusnya, catatan = nullif(btrim(p_catatan), '')
  where id = v_id;
  perform tulis_log('sesi_kas', 'tutup_kas', v_id::text, 'Kas #' || v_id,
    jsonb_build_object('kas_seharusnya', v_seharusnya, 'kas_fisik', p_kas_fisik, 'selisih', p_kas_fisik - v_seharusnya));
  return ringkasan_kas(v_id);
end $$;

-- =====================================================================
-- G. TRANSAKSI
-- =====================================================================
drop function if exists public.buat_transaksi(uuid, jsonb, integer, text, integer, bigint, boolean, text, text, text);
create or replace function public.buat_transaksi(
  p_token        uuid,
  p_items        jsonb,                 -- [{"produk_id":1,"qty":2}, ...]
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
    insert into transaksi_detail (transaksi_id, produk_id, nama_produk, harga, qty, subtotal, hpp)
    values (v_trx.id, v_produk.id, v_produk.nama, v_produk.harga, v_qty, v_produk.harga * v_qty, v_hpp_item);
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

create or replace function public.batalkan_transaksi(p_token uuid, p_id bigint, p_alasan text)
returns void language plpgsql security definer set search_path = public as $$
declare k karyawan; v_trx transaksi; v_sesi bigint;
begin
  k := cek_izin(p_token, 'batal');
  if coalesce(btrim(p_alasan), '') = '' then raise exception 'Alasan pembatalan wajib diisi'; end if;
  select * into v_trx from transaksi where id = p_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan'; end if;
  if v_trx.status = 'batal' then raise exception 'Transaksi sudah dibatalkan'; end if;

  -- uang tunai dikembalikan dari laci yang sedang dibuka
  select id into v_sesi from sesi_kas where perangkat = auth.uid() and ditutup_at is null;
  if v_sesi is null then
    select id into v_sesi from sesi_kas where id = v_trx.sesi_kas_id and ditutup_at is null;
  end if;
  if v_trx.metode_bayar = 'tunai' and v_sesi is null then
    raise exception 'Buka kas dulu: uang tunai transaksi ini dikembalikan dari laci kas.';
  end if;

  update transaksi set status = 'batal', alasan_batal = btrim(p_alasan), dibatalkan_at = now(),
         dibatalkan_oleh = k.nama, batal_sesi_kas_id = v_sesi
  where id = p_id;

  with kembali as (select bahan_id, -jumlah as qty from bahan_log where transaksi_id = p_id and tipe = 'penjualan'),
  upd as (
    update bahan b set stok = b.stok + kb.qty from kembali kb where b.id = kb.bahan_id returning b.id, kb.qty, b.stok
  )
  insert into bahan_log (bahan_id, tipe, jumlah, stok_akhir, keterangan, transaksi_id, user_id, karyawan_nama)
  select id, 'batal', qty, stok, 'Batal ' || v_trx.no_transaksi, p_id, auth.uid(), k.nama from upd;

  perform tulis_log('transaksi', 'batal', p_id::text, v_trx.no_transaksi,
    jsonb_build_object('total', v_trx.total, 'alasan', btrim(p_alasan)));
end $$;

create or replace function public.ubah_stok_bahan(
  p_token       uuid,
  p_bahan_id    bigint,
  p_tipe        text,              -- 'masuk' | 'terbuang' | 'penyesuaian'
  p_qty         numeric,           -- masuk/terbuang: jumlah; penyesuaian: stok hasil hitung fisik
  p_harga_total numeric default 0, -- hanya untuk 'masuk': total uang belanja
  p_keterangan  text default null
) returns public.bahan
language plpgsql security definer set search_path = public as $$
declare k karyawan; v_b bahan; v_selisih numeric;
begin
  if coalesce(p_tipe, '') not in ('masuk', 'terbuang', 'penyesuaian') then raise exception 'Tipe tidak dikenal'; end if;
  k := cek_izin(p_token, case when p_tipe = 'penyesuaian' then 'opname' else 'stok' end);
  if p_qty is null or p_qty < 0 or (p_tipe <> 'penyesuaian' and p_qty = 0) then raise exception 'Jumlah tidak valid'; end if;
  if p_qty > 1000000000 or coalesce(p_harga_total, 0) < 0 then raise exception 'Angka tidak wajar'; end if;
  select * into v_b from bahan where id = p_bahan_id for update;
  if not found then raise exception 'Bahan tidak ditemukan'; end if;
  if not v_b.aktif then raise exception 'Bahan % sudah nonaktif', v_b.nama; end if;

  if p_tipe = 'masuk' then
    if coalesce(p_harga_total, 0) > 0 then   -- modal rata-rata tertimbang
      v_b.harga_satuan := (v_b.stok * v_b.harga_satuan + p_harga_total) / (v_b.stok + p_qty);
    end if;
    v_selisih := p_qty;
  elsif p_tipe = 'terbuang' then
    if p_qty > v_b.stok then
      raise exception 'Jumlah terbuang melebihi stok (sisa % %)', trim_scale(v_b.stok), v_b.satuan;
    end if;
    v_selisih := -p_qty;
  else
    v_selisih := p_qty - v_b.stok;
  end if;

  perform set_config('qasa.ubah_stok', '1', true);
  update bahan set stok = stok + v_selisih, harga_satuan = round(v_b.harga_satuan, 2) where id = p_bahan_id returning * into v_b;
  insert into bahan_log (bahan_id, tipe, jumlah, stok_akhir, keterangan, user_id, karyawan_nama)
  values (p_bahan_id, p_tipe, v_selisih, v_b.stok, nullif(btrim(p_keterangan), ''), auth.uid(), k.nama);
  return v_b;
end $$;

-- =====================================================================
-- H. MASTER DATA (HANYA LEWAT FUNGSI)
-- =====================================================================

-- H1. Kategori (izin: produk)
create or replace function public.simpan_kategori(p_token uuid, p_id bigint, p_nama text, p_ikon text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform cek_izin(p_token, 'produk');
  if coalesce(btrim(p_nama), '') = '' then raise exception 'Nama kategori wajib diisi'; end if;
  if coalesce(p_ikon, 'package') not in ('utensils', 'cup-soda', 'cookie', 'package') then raise exception 'Ikon tidak dikenal'; end if;
  if exists (select 1 from kategori where lower(btrim(nama)) = lower(btrim(p_nama)) and id is distinct from p_id) then
    raise exception 'Kategori "%" sudah ada', btrim(p_nama);
  end if;
  if p_id is null then
    insert into kategori (nama, ikon, urutan)
    values (btrim(p_nama), coalesce(p_ikon, 'package'), coalesce((select max(urutan) from kategori), 0) + 1)
    returning id into v_id;
  else
    update kategori set nama = btrim(p_nama), ikon = coalesce(p_ikon, ikon) where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Kategori tidak ditemukan'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.hapus_kategori(p_token uuid, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform cek_izin(p_token, 'produk');
  delete from kategori where id = p_id;   -- menu di dalamnya menjadi tanpa kategori
  if not found then raise exception 'Kategori tidak ditemukan'; end if;
end $$;

-- H2. Menu + resep sekaligus (izin: produk). Semua atau tidak sama sekali.
create or replace function public.simpan_produk(
  p_token uuid, p_id bigint, p_nama text, p_harga integer, p_kategori_id bigint,
  p_sku text, p_aktif boolean, p_gambar_url text, p_resep jsonb   -- [{"bahan_id":1,"qty":200}, ...]
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_lama jsonb; v_baru jsonb; v_resep jsonb := coalesce(p_resep, '[]');
begin
  perform cek_izin(p_token, 'produk');
  p_sku := nullif(btrim(p_sku), '');
  if coalesce(btrim(p_nama), '') = '' then raise exception 'Nama menu wajib diisi'; end if;
  if length(btrim(p_nama)) > 80 then raise exception 'Nama menu maksimal 80 huruf'; end if;
  if p_harga is null or p_harga <= 0 then raise exception 'Harga jual harus lebih dari 0'; end if;
  if p_harga > 100000000 then raise exception 'Harga jual terlalu besar'; end if;
  if exists (select 1 from produk where lower(btrim(nama)) = lower(btrim(p_nama)) and id is distinct from p_id) then
    raise exception 'Menu "%" sudah ada', btrim(p_nama);
  end if;
  if p_sku is not null and exists (select 1 from produk where lower(sku) = lower(p_sku) and id is distinct from p_id) then
    raise exception 'SKU "%" sudah dipakai menu lain', p_sku;
  end if;
  if p_kategori_id is not null and not exists (select 1 from kategori where id = p_kategori_id) then
    raise exception 'Kategori tidak ditemukan';
  end if;

  if jsonb_typeof(v_resep) <> 'array' then raise exception 'Format resep tidak valid'; end if;
  if exists (select 1 from jsonb_array_elements(v_resep) r
             where round(coalesce((r ->> 'qty')::numeric, 0), 2) <= 0) then
    raise exception 'Jumlah bahan di resep minimal 0,01';
  end if;
  if (select count(*) from jsonb_array_elements(v_resep)) <>
     (select count(distinct r ->> 'bahan_id') from jsonb_array_elements(v_resep) r) then
    raise exception 'Ada bahan yang dipilih dua kali di resep';
  end if;
  if exists (select 1 from jsonb_array_elements(v_resep) r
             left join bahan b on b.id = (r ->> 'bahan_id')::bigint where b.id is null or not b.aktif) then
    raise exception 'Ada bahan di resep yang tidak ditemukan atau sudah nonaktif';
  end if;

  if p_id is null then
    insert into produk (nama, harga, kategori_id, sku, aktif, gambar_url)
    values (btrim(p_nama), p_harga, p_kategori_id, p_sku, coalesce(p_aktif, true), nullif(btrim(p_gambar_url), ''))
    returning id into v_id;
  else
    select jsonb_agg(jsonb_build_object('bahan', b.nama, 'qty', r.qty) order by b.nama) into v_lama
      from resep r join bahan b on b.id = r.bahan_id where r.produk_id = p_id;
    update produk set nama = btrim(p_nama), harga = p_harga, kategori_id = p_kategori_id, sku = p_sku,
           aktif = coalesce(p_aktif, aktif), gambar_url = nullif(btrim(p_gambar_url), '')
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Menu tidak ditemukan'; end if;
  end if;

  delete from resep where produk_id = v_id;
  insert into resep (produk_id, bahan_id, qty)
  select v_id, (r ->> 'bahan_id')::bigint, round((r ->> 'qty')::numeric, 2) from jsonb_array_elements(v_resep) r;

  select jsonb_agg(jsonb_build_object('bahan', b.nama, 'qty', r.qty) order by b.nama) into v_baru
    from resep r join bahan b on b.id = r.bahan_id where r.produk_id = v_id;
  if v_lama is distinct from v_baru then
    perform tulis_log('resep', case when p_id is null then 'tambah' else 'ubah' end, v_id::text, btrim(p_nama),
      jsonb_build_object('resep', jsonb_build_object('dari', v_lama, 'ke', v_baru)));
  end if;
  return v_id;
end $$;

create or replace function public.hapus_produk(p_token uuid, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform cek_izin(p_token, 'produk');
  delete from produk where id = p_id;     -- resep ikut terhapus; riwayat transaksi tetap menyimpan nama menu
  if not found then raise exception 'Menu tidak ditemukan'; end if;
end $$;

-- H3. Bahan baku (izin: stok). Stok hanya berubah lewat ubah_stok_bahan supaya tercatat.
create or replace function public.simpan_bahan(
  p_token uuid, p_id bigint, p_nama text, p_satuan text, p_stok_min numeric, p_harga_satuan numeric,
  p_stok_awal numeric default 0
) returns bigint language plpgsql security definer set search_path = public as $$
declare k karyawan; v_id bigint; v_lama bahan; v_dipakai text;
begin
  k := cek_izin(p_token, 'stok');
  if coalesce(btrim(p_nama), '') = '' then raise exception 'Nama bahan wajib diisi'; end if;
  if coalesce(btrim(p_satuan), '') = '' then raise exception 'Satuan wajib diisi'; end if;
  if coalesce(p_stok_min, 0) < 0 or coalesce(p_harga_satuan, 0) < 0 or coalesce(p_stok_awal, 0) < 0 then
    raise exception 'Angka tidak boleh minus';
  end if;
  if exists (select 1 from bahan where lower(btrim(nama)) = lower(btrim(p_nama)) and id is distinct from p_id) then
    raise exception 'Bahan "%" sudah ada', btrim(p_nama);
  end if;

  if p_id is null then
    insert into bahan (nama, satuan, stok, stok_min, harga_satuan)
    values (btrim(p_nama), btrim(p_satuan), 0, coalesce(p_stok_min, 0), coalesce(p_harga_satuan, 0))
    returning id into v_id;
    if coalesce(p_stok_awal, 0) > 0 then
      update bahan set stok = p_stok_awal where id = v_id;
      insert into bahan_log (bahan_id, tipe, jumlah, stok_akhir, keterangan, user_id, karyawan_nama)
      values (v_id, 'masuk', p_stok_awal, p_stok_awal, 'Stok awal', auth.uid(), k.nama);
    end if;
  else
    select * into v_lama from bahan where id = p_id for update;
    if not found then raise exception 'Bahan tidak ditemukan'; end if;
    if v_lama.satuan <> btrim(p_satuan) then
      select string_agg(p.nama, ', ' order by p.nama) into v_dipakai
        from resep r join produk p on p.id = r.produk_id where r.bahan_id = p_id;
      if v_dipakai is not null then
        raise exception 'Satuan tidak bisa diubah karena bahan dipakai di resep: %', v_dipakai;
      end if;
    end if;
    update bahan set nama = btrim(p_nama), satuan = btrim(p_satuan), stok_min = coalesce(p_stok_min, 0),
           harga_satuan = coalesce(p_harga_satuan, harga_satuan)
    where id = p_id returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.atur_bahan_aktif(p_token uuid, p_id bigint, p_aktif boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_dipakai text;
begin
  perform cek_izin(p_token, 'stok');
  if not coalesce(p_aktif, true) then
    select string_agg(p.nama, ', ' order by p.nama) into v_dipakai
      from resep r join produk p on p.id = r.produk_id where r.bahan_id = p_id and p.aktif;
    if v_dipakai is not null then
      raise exception 'Bahan masih dipakai di resep menu: %. Ubah resepnya dulu.', v_dipakai;
    end if;
  end if;
  update bahan set aktif = coalesce(p_aktif, true) where id = p_id;
  if not found then raise exception 'Bahan tidak ditemukan'; end if;
end $$;

-- H4. Pelanggan (izin: pelanggan)
create or replace function public.simpan_pelanggan(p_token uuid, p_id bigint, p_nama text, p_telepon text, p_catatan text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_telp text := nullif(regexp_replace(coalesce(p_telepon, ''), '[\s\-\.\(\)]', '', 'g'), '');
begin
  perform cek_izin(p_token, 'pelanggan');
  if coalesce(btrim(p_nama), '') = '' then raise exception 'Nama pelanggan wajib diisi'; end if;
  if v_telp is not null and v_telp !~ '^\+?[0-9]{8,15}$' then raise exception 'Nomor telepon tidak valid (8–15 angka)'; end if;
  if v_telp is not null and exists (select 1 from pelanggan where telepon = v_telp and id is distinct from p_id) then
    raise exception 'Nomor % sudah terdaftar atas nama %', v_telp, (select nama from pelanggan where telepon = v_telp limit 1);
  end if;
  if p_id is null then
    insert into pelanggan (nama, telepon, catatan) values (btrim(p_nama), v_telp, nullif(btrim(p_catatan), ''))
    returning id into v_id;
  else
    update pelanggan set nama = btrim(p_nama), telepon = v_telp, catatan = nullif(btrim(p_catatan), '')
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Pelanggan tidak ditemukan'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.hapus_pelanggan(p_token uuid, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform cek_izin(p_token, 'pelanggan');
  delete from pelanggan where id = p_id;   -- transaksinya tetap ada (tanpa nama pelanggan)
  if not found then raise exception 'Pelanggan tidak ditemukan'; end if;
end $$;

-- H5. Pengaturan toko (izin: pengaturan)
create or replace function public.simpan_pengaturan(
  p_token uuid, p_nama_toko text, p_alamat text, p_telepon text,
  p_pajak_persen numeric, p_pajak_aktif boolean, p_footer_struk text
) returns void language plpgsql security definer set search_path = public as $$
begin
  perform cek_izin(p_token, 'pengaturan');
  if coalesce(btrim(p_nama_toko), '') = '' then raise exception 'Nama toko wajib diisi'; end if;
  if p_pajak_persen is null or p_pajak_persen < 0 or p_pajak_persen > 100 then raise exception 'Tarif pajak harus 0–100%%'; end if;
  update pengaturan set nama_toko = btrim(p_nama_toko), alamat = nullif(btrim(p_alamat), ''),
         telepon = nullif(btrim(p_telepon), ''), pajak_persen = p_pajak_persen,
         pajak_aktif = coalesce(p_pajak_aktif, false), footer_struk = nullif(btrim(p_footer_struk), '')
  where id = 1;
end $$;

-- H6. Akun login perangkat (izin: pengaturan + perangkat admin)
create or replace function public.ubah_akun_perangkat(p_token uuid, p_id uuid, p_role text, p_aktif boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform cek_izin(p_token, 'pengaturan');
  if not public.is_admin() then raise exception 'Hanya perangkat admin yang bisa mengubah akun perangkat'; end if;
  if p_role is not null and p_role not in ('admin', 'kasir') then raise exception 'Peran tidak dikenal'; end if;
  if p_id = auth.uid() and (p_role = 'kasir' or p_aktif = false) then
    raise exception 'Tidak bisa menurunkan atau menonaktifkan akun perangkat yang sedang dipakai';
  end if;
  update profiles set role = coalesce(p_role, role), aktif = coalesce(p_aktif, aktif) where id = p_id;
  if not found then raise exception 'Akun tidak ditemukan'; end if;
  if not exists (select 1 from profiles where role = 'admin' and aktif) then
    raise exception 'Harus ada minimal satu akun admin yang aktif';
  end if;
end $$;

-- =====================================================================
-- I. LAPORAN, RIWAYAT KAS, RIWAYAT AKTIVITAS
-- =====================================================================
drop function if exists public.laporan(date, date);
create or replace function public.laporan(p_token uuid, p_dari date, p_sampai date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  perform cek_izin(p_token, 'laporan');
  if p_dari is null or p_sampai is null or p_dari > p_sampai then raise exception 'Rentang tanggal tidak valid'; end if;
  if p_sampai - p_dari > 366 then raise exception 'Rentang laporan maksimal 1 tahun'; end if;

  with t as (select * from transaksi where status = 'selesai' and tanggal between p_dari and p_sampai)
  select jsonb_build_object(
    'penjualan', coalesce((select sum(subtotal - diskon) from t), 0),
    'pajak',     coalesce((select sum(pajak) from t), 0),
    'diskon',    coalesce((select sum(diskon) from t), 0),
    'hpp',       coalesce((select sum(hpp) from t), 0),
    'jumlah',    (select count(*) from t),
    'batal',     (select count(*) from transaksi where status = 'batal' and tanggal between p_dari and p_sampai),
    'harian', coalesce((
      select jsonb_agg(jsonb_build_object('tanggal', d::date, 'total', coalesce(x.total, 0), 'jumlah', coalesce(x.jml, 0)) order by d)
      from generate_series(p_dari, p_sampai, interval '1 day') d
      left join (select tanggal tgl, sum(subtotal - diskon) total, count(*) jml from t group by 1) x on x.tgl = d::date), '[]'),
    'terlaris', coalesce((
      select jsonb_agg(row_to_json(z)) from (
        select d.nama_produk as nama, sum(d.qty)::int as qty, sum(d.subtotal)::int as total
        from transaksi_detail d join t on t.id = d.transaksi_id
        group by d.nama_produk order by 2 desc, 3 desc limit 10) z), '[]'),
    'metode', coalesce((
      select jsonb_agg(row_to_json(m)) from (
        select metode_bayar as metode, count(*)::int as jumlah, sum(total)::int as total
        from t group by 1 order by 3 desc) m), '[]'),
    'karyawan', coalesce((
      select jsonb_agg(row_to_json(c)) from (
        select coalesce(karyawan_nama, '-') as nama, count(*)::int as jumlah, sum(total)::int as total
        from t group by 1 order by 3 desc) c), '[]')
  ) into v;
  return v;
end $$;

create or replace function public.riwayat_kas(p_token uuid, p_dari date, p_sampai date)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform cek_izin(p_token, 'laporan');
  return coalesce((
    select jsonb_agg(ringkasan_kas(s.id) order by s.dibuka_at desc)
    from sesi_kas s
    where (s.dibuka_at at time zone 'Asia/Jakarta')::date between p_dari and p_sampai), '[]');
end $$;

create or replace function public.riwayat_aktivitas(p_token uuid, p_batas int default 100)
returns setof public.log_aktivitas language plpgsql security definer set search_path = public as $$
begin
  perform cek_izin(p_token, 'pengaturan');
  return query select * from log_aktivitas order by id desc limit least(greatest(coalesce(p_batas, 100), 1), 500);
end $$;

-- =====================================================================
-- J. HAK AKSES: APLIKASI HANYA MEMBACA, SEMUA PERUBAHAN LEWAT FUNGSI
-- =====================================================================

-- J1. Hapus izin tulis langsung ke tabel
do $$
declare t text;
begin
  foreach t in array array['kategori', 'bahan', 'produk', 'resep', 'pengaturan', 'profiles', 'pelanggan'] loop
    execute format('drop policy if exists "admin" on public.%I', t);
    execute format('drop policy if exists "semua" on public.%I', t);
  end loop;
end $$;
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke select on all tables in schema public from anon;
revoke all on public.karyawan, public.karyawan_sesi, public.sesi_kas, public.log_aktivitas from anon, authenticated;
alter default privileges in schema public revoke insert, update, delete, truncate on tables from anon, authenticated;

-- J2. Fungsi: hanya akun login; fungsi internal tidak bisa dipanggil dari aplikasi
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function
  public.buat_sesi(bigint), public.karyawan_dari_token(uuid), public.ringkasan_kas(bigint),
  public.tulis_log(text, text, text, text, jsonb)
  from authenticated;
grant execute on function public.email_dari_username(text) to anon;            -- login pakai username
grant execute on function public.handle_new_user(), public.catat_aktivitas() to public;   -- dipakai trigger
alter default privileges in schema public revoke execute on functions from public, anon;

-- J3. Foto produk: maks 2 MB, hanya gambar; upload oleh akun perangkat aktif
update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'produk';
drop policy if exists "foto_produk_admin_upload" on storage.objects;
drop policy if exists "foto_produk_admin_ubah"   on storage.objects;
drop policy if exists "foto_produk_admin_hapus"  on storage.objects;
drop policy if exists "foto_produk_upload" on storage.objects;
drop policy if exists "foto_produk_ubah"   on storage.objects;
drop policy if exists "foto_produk_hapus"  on storage.objects;
create policy "foto_produk_upload" on storage.objects for insert to authenticated with check (bucket_id = 'produk' and public.is_aktif());
create policy "foto_produk_ubah"   on storage.objects for update to authenticated using (bucket_id = 'produk' and public.is_aktif());
create policy "foto_produk_hapus"  on storage.objects for delete to authenticated using (bucket_id = 'produk' and public.is_aktif());

commit;

-- Hasil yang diharapkan: "Success. No rows returned"
-- Lanjutkan dengan 008 (cek kesehatan): semua kolom "hasil" harus OK.
