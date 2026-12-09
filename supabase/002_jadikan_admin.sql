-- =====================================================================
-- QASA POS — SQL 002: Jadikan sebuah akun sebagai ADMIN (dan aktifkan)
-- Akun bisa dibuat lewat Authentication > Add user, ATAU login sekali pakai Google.
-- Ganti email di bawah dengan email akun tersebut, lalu Run.
-- =====================================================================
update public.profiles
set role = 'admin', aktif = true
where id = (select id from auth.users where email = 'admin@qasa.id');

-- Hasil yang diharapkan: "Success. 1 row affected"
-- Cek: select nama, username, role, aktif from public.profiles;
