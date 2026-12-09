-- =====================================================================
--  QASA POS — SQL 009: Masuk karyawan = pilih nama + PIN
--  Project : QASA POS (Supabase)
--  Isi     : 1) PIN boleh sama antar karyawan (supaya PIN orang lain
--               tidak ketahuan lewat pesan "PIN sudah dipakai")
--            2) layar masuk: pilih nama karyawan dulu, lalu PIN
--  Catatan : jalankan setelah 007. Aman dijalankan ulang.
-- =====================================================================

-- 1. Daftar nama karyawan aktif untuk layar masuk (tanpa PIN / hak akses)
create or replace function public.karyawan_untuk_masuk()
returns table (id bigint, nama text, jabatan text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_aktif() then raise exception 'Akun perangkat belum aktif'; end if;
  return query select k.id, k.nama, k.jabatan from karyawan k where k.aktif order by k.id;
end $$;

-- 2. Masuk: karyawan yang dipilih + PIN miliknya
drop function if exists public.masuk_karyawan(text);
create or replace function public.masuk_karyawan(p_id bigint, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_aktif() then raise exception 'Akun perangkat belum aktif'; end if;
  if not exists (select 1 from karyawan where id = p_id and aktif and pin_hash = crypt(p_pin, pin_hash)) then
    perform pg_sleep(0.5);   -- memperlambat tebak-tebakan PIN
    raise exception 'PIN salah';
  end if;
  return buat_sesi(p_id);
end $$;

-- 3. Simpan karyawan tanpa cek "PIN sudah dipakai"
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

grant execute on function public.karyawan_untuk_masuk(), public.masuk_karyawan(bigint, text) to authenticated;
revoke execute on function public.karyawan_untuk_masuk(), public.masuk_karyawan(bigint, text) from anon;

-- Hasil yang diharapkan: "Success. No rows returned"
