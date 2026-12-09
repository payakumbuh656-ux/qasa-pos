# Panduan Pengembangan — Qasa POS

Aplikasi kasir F&B, tugas akhir mata kuliah Pemrograman Web (UNP). Walau tugas akhir, standarnya dibuat "rasa production".

## Stack
- React + Vite + TypeScript, lucide-react, react-router-dom, @supabase/supabase-js
- Jalankan lokal: `npm install` lalu `npm run dev` → http://localhost:5173
- Konfigurasi Supabase lewat `.env` (lihat `.env.example`). Jangan pernah commit `.env`, password, PIN, anon key, atau client secret.
- Supabase project khusus "QASA POS". Jangan pernah memakai database IndotechPOS (produk production terpisah).

## Konsep F&B (wajib)
- Stok = bahan baku. Menu punya resep per porsi; "stok" menu = jumlah porsi yang bisa dibuat dari bahan.
- Penjualan memotong bahan; pembatalan mengembalikan bahan.
- HPP = resep × modal bahan.
- Semua alur harus tetap simpel untuk kasir.

## Aturan database
- Aplikasi hanya boleh SELECT ke tabel. Semua operasi tulis lewat fungsi RPC yang mengecek izin karyawan (`cek_izin`, token sesi karyawan).
- Fitur baru yang mengubah data = fungsi RPC baru di file SQL bernomor berikutnya di `supabase/` (lanjut dari 010), dengan header terstruktur (judul, tujuan, cara menjalankan).
- Pertahankan: constraint (stok ≥ 0, total/kembalian konsisten, pajak 0–100, nama tidak kosong), kunci bahan berurutan (anti deadlock), anti transaksi dobel (`p_kunci` uuid per checkout).
- Nomor transaksi `#0001` reset harian, unik per (tanggal WIB, nomor).
- `008_cek_kesehatan_database.sql` harus tetap lolos semua cek setelah perubahan SQL.

## Karyawan & hak akses
- Akun perangkat login sekali; karyawan masuk dengan pilih nama + PIN (4–6 angka, bcrypt). PIN boleh sama antar karyawan.
- 10 izin: kasir, transaksi, diskon, batal, produk, stok, opname, pelanggan, laporan, pengaturan. Dicek di UI **dan** di database.
- PIN salah 5x → terkunci 5 menit. "Ganti Shift" = ganti karyawan, tidak menutup kas.
- Sesi kas: buka kas (modal awal) wajib sebelum jualan; tutup kas hitung fisik + selisih (catatan wajib bila ada selisih).

## Desain
- Tema biru, dipoles halus: natural, mewah, berkelas — bukan tampilan template. Jangan diganti ke gaya plain/minimalis.
- Popup tanpa blur, latar redup tipis. Detail/form edit = drawer kanan; aksi singkat (bayar, konfirmasi) = popup tengah. Popup bayar 2 kolom tanpa scroll.
- Halaman Kasir: hanya daftar menu yang di-scroll; cari & kategori tetap di atas.

## Alur kerja
- Pastikan `npm run build` lolos sebelum commit.
- Commit kecil dan jelas, pesan commit berbahasa Indonesia.
- Perubahan besar (hapus file, ubah skema, ubah alur bisnis) dikonfirmasi dulu ke pemilik project.
