# Qasa POS

Aplikasi kasir (Point of Sale) berbasis web — Tugas Akhir Pemrograman Web.

**Stack:** React + Vite + TypeScript, Supabase (database & auth), lucide-react.

## Fitur
Kasir F&B (dine in / take away, meja, pelanggan, diskon, PPN, tunai/kartu/QRIS, struk), sesi kas (buka/tutup laci + selisih),
riwayat & pembatalan transaksi, menu + resep + HPP/margin + foto, stok bahan baku (masuk, terbuang, opname, riwayat),
pelanggan, laporan + per karyawan + riwayat kas + export CSV, karyawan dengan PIN & 10 hak akses, log aktivitas. Penjelasan lengkap: **[PANDUAN-FITUR.md](PANDUAN-FITUR.md)**.

## Setup Supabase (sekali saja)
> Gunakan project Supabase **khusus Qasa**. Jalankan file di folder `supabase/` lewat **SQL Editor**, berurutan:

| Urutan | File | Isi |
|---|---|---|
| 1 | `000_SETUP_LENGKAP.sql` | Struktur F&B, fungsi, RLS, data contoh, foto produk, login Google |
| 2 | Authentication → Add user (Auto Confirm) | Akun perangkat, mis. `admin@qasa.id` |
| 3 | `002_jadikan_admin.sql` | Jadikan akun itu admin |
| 4 | `005_hak_akses_api.sql` | Izin Data API (wajib di project Supabase baru) |
| 5 | `007_karyawan_dan_hak_akses.sql` | Karyawan, PIN, hak akses, nomor #0001 |
| 6 | `009_masuk_pilih_karyawan.sql` | Masuk: pilih nama + PIN |
| 7 | `010_standar_production.sql` | Standar production: semua perubahan lewat fungsi + izin, constraint, index, anti transaksi dobel, kunci PIN, sesi kas, log aktivitas |
| 8 | `011_catatan_per_item.sql` | Catatan per item di keranjang (mis. "kurang gula") tersimpan & tercetak di struk |
| 9 | `012_perbaikan_baca_pelanggan.sql` | Izin baca tabel pelanggan (hilang sejak 010) |
| – | `008_cek_kesehatan_database.sql` | Cek (hanya membaca) — 26 cek, semua harus OK |
| – | `006_bersihkan_data_tes.sql` | Hapus data tes sebelum presentasi |

Lalu **Project Settings → API**: salin *Project URL* dan *anon public key* ke `.env`.

## Login dengan Google (opsional)
1. **SQL Editor** → jalankan `supabase/004_login_google.sql`.
2. **Google Cloud Console** → APIs & Services → OAuth consent screen (External, isi nama app "Qasa POS") →
   Credentials → Create credentials → OAuth client ID → *Web application* →
   Authorized redirect URI: `https://<PROJECT-REF>.supabase.co/auth/v1/callback` → salin Client ID & Client Secret.
3. **Supabase → Authentication → Sign In / Providers → Google** → Enable → tempel Client ID & Secret → Save.
4. **Supabase → Authentication → URL Configuration** → Site URL `http://localhost:5173`, Redirect URLs tambah `http://localhost:5173/**`.
5. Akun yang pertama kali masuk lewat Google berstatus **nonaktif**. Admin mengaktifkannya di **Pengaturan → Pengguna**.
   Untuk menjadikan akun Google kamu sendiri sebagai admin: login Google sekali, lalu jalankan `002_jadikan_admin.sql` dengan email Gmail-mu.

## Menjalankan di lokal
```bash
npm install
cp .env.example .env     # Windows: copy .env.example .env
# isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di .env
npm run dev
```
Buka http://localhost:5173 → login dengan `admin` / password tadi.

## Struktur folder
```
src/
├── components/   Layout, Modal, Struk, StatCard, Toaster, Logo, KategoriIcon
├── context/      AuthContext (login, sesi, profil)
├── lib/          supabase client, format angka/tanggal, toast
├── pages/        Login, Kasir, Transaksi, Produk, Stok, Pelanggan, Laporan, Pengaturan
├── types.ts      tipe data
└── index.css     seluruh style
supabase/         file SQL bernomor (jalankan berurutan)
```

## Catatan untuk tim
- File `.env` **tidak** ikut di-commit (berisi kunci). Bagikan isinya lewat chat ke anggota kelompok.
- Perubahan database selalu lewat file SQL bernomor baru di folder `supabase/`.
- Aplikasi **hanya membaca** tabel. Semua perubahan data lewat fungsi database (`supabase.rpc(...)`) yang memeriksa izin karyawan.
  Menambah fitur yang mengubah data = menambah fungsi baru di SQL bernomor, bukan `.insert()` / `.update()` dari React.
- Setelah menjalankan SQL baru, jalankan `008` — semua baris harus **OK**.
