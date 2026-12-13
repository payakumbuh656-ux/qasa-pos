# Panduan Fitur Qasa POS

Qasa adalah aplikasi kasir untuk usaha F&B (makanan & minuman). Bedanya dengan kasir toko biasa:
**stok yang disimpan adalah bahan baku, bukan menu.** "Stok" yang tampil di menu adalah *berapa porsi yang masih bisa dibuat* dari bahan yang ada.

---

## Konsep inti: Bahan Baku → Resep → Menu

```
Bahan baku (disimpan stoknya)        Resep 1 porsi Nasi Goreng       Stok menu di kasir
  Beras        9.600 gram   ──┐        Beras      200 gram           9.600 / 200 = 48
  Telur           58 pcs    ──┼──►     Telur        1 pcs     ──►    58 / 1      = 58   ──► Stok: 48
  Minyak       4.200 ml     ──┤        Minyak      15 ml             4.200 / 15  = 280      (ambil yang paling kecil)
  Bumbu racik  1.985 gram   ──┘        Bumbu       15 gram           1.985 / 15  = 132
```

- Setiap menu terjual, bahan dipotong otomatis sesuai resep × jumlah porsi.
- Satu bahan bisa dipakai banyak menu (telur dipakai Nasi Goreng & Mie Goreng). Kalau telur habis, kedua menu ikut "Habis".
- Menu tanpa resep → stoknya tidak dilacak (tampil "Stok: –"), tetap bisa dijual.
- **HPP (modal per porsi)** dihitung otomatis dari resep × modal bahan. Dari situ laporan bisa menghitung **laba kotor**.

---

## Karyawan, shift & hak akses
- **Dua lapis masuk:** akun perangkat (email/Google) login sekali di laptop/tablet kasir, lalu **karyawan masuk dengan memilih nama + PIN** (4–6 angka). Seperti Moka/Majoo.
- **Ganti shift:** tombol **Ganti Shift** di kanan atas (atau klik nama karyawan di bawah sidebar). Layar kembali ke "Siapa yang bertugas?", karyawan berikutnya memilih namanya dan memasukkan PIN.
- **Pertama kali:** muncul layar *Buat PIN Pemilik* — akun Pemilik punya semua akses.
- **Kelola karyawan:** Pengaturan → *Karyawan & Hak Akses* → Tambah/Edit/Nonaktifkan/Hapus. Pilih jabatan (Pemilik, Manajer, Kasir, Dapur/Gudang) untuk mengisi hak akses otomatis, lalu sesuaikan per centang.
- **10 hak akses:** Kasir, Riwayat transaksi, Diskon, Pembatalan, Menu/resep, Stok masuk/terbuang, Stok opname, Pelanggan, Laporan, Pengaturan.
- **Aman dua lapis:** menu yang tidak diizinkan disembunyikan, **dan** database menolak aksinya walau dicoba lewat jalur lain. PIN disimpan terenkripsi (bcrypt) dan tidak bisa dibaca aplikasi. PIN boleh sama antar karyawan (supaya PIN orang lain tidak ketahuan); PIN salah diberi jeda.
- **Penanggung jawab tercatat:** setiap transaksi menyimpan nama karyawan (tampil di struk & kolom *Dilayani oleh*), pembatalan mencatat *dibatalkan oleh*, riwayat stok mencatat siapa yang mengubah.
- **Nomor transaksi:** `#0001`, `#0002`, … mulai lagi dari `#0001` setiap hari. Dijamin unik walau beberapa kasir membayar di detik yang sama.
- **PIN dikunci:** salah 5 kali → PIN karyawan itu terkunci 5 menit (tercatat di log). Mengganti PIN di Pengaturan langsung membuka kuncinya.
- **Izin langsung berlaku:** kalau pemilik mengubah hak akses karyawan yang sedang bertugas, menu di layarnya ikut berubah dalam ±1 menit tanpa perlu login ulang.

## Sesi kas (laci uang)
Seperti Moka/Majoo: uang di laci dipertanggungjawabkan per shift.
1. **Buka kas** — sebelum jualan pertama, kasir mengisi *modal awal* (uang kembalian di laci). Tanpa kas dibuka, kasir tidak bisa berjualan.
2. **Selama shift** — setiap penjualan tunai menambah uang seharusnya di laci; pembatalan transaksi tunai menguranginya (uang dikembalikan dari laci). QRIS/kartu dicatat terpisah.
3. **Tutup kas** — tombol *Tutup kas* di bawah judul panel transaksi. Sistem menampilkan *uang seharusnya*, kasir mengisi *uang hasil hitung fisik*. Selisih (pas / kurang / lebih) langsung terlihat; kalau ada selisih, **catatan wajib diisi**.
4. **Laporan → Riwayat kas** menampilkan semua sesi: siapa membuka/menutup, modal, seharusnya, di laci, selisih, catatan.

Satu perangkat = satu laci: hanya boleh ada satu kas terbuka per akun perangkat. *Ganti Shift* (ganti karyawan) tidak menutup kas; tutup kas dilakukan saat serah terima uang.

## Log aktivitas
Pengaturan → **Log aktivitas**: siapa mengubah apa dan kapan, dicatat otomatis oleh database (bukan oleh aplikasi, jadi tidak bisa dilewati):
perubahan harga/menu/resep/kategori, bahan baku, pelanggan, pengaturan toko, karyawan & hak akses (PIN hanya ditulis "diganti"),
akun perangkat, buka/tutup kas, pembatalan transaksi, karyawan masuk, dan PIN terkunci. Log tidak bisa diedit atau dihapus dari aplikasi.

## 1. Kasir (POS)
Alur: **pilih menu → (opsional) atur pesanan → Bayar (F12) → struk.**
- Klik kartu menu untuk menambah ke keranjang; atur jumlah dengan − / +.
- Cari menu lewat nama/SKU. Scanner barcode: ketik/scan SKU lalu Enter → langsung masuk keranjang.
- **Dine In / Take Away**, nomor **meja**, dan **pelanggan** (opsional, default "Pelanggan umum").
- **Diskon** (nominal) dan **PPN** on/off per transaksi.
- Pembayaran: Tunai (dengan tombol uang pas / 50rb / 100rb dan kembalian otomatis), Kartu, QRIS, Lainnya. Non-tunai dicatat sebesar total.
- **Anti transaksi dobel:** tombol bayar ditekan dua kali, atau koneksi putus lalu dicoba lagi, tetap jadi satu transaksi (setiap checkout punya kunci unik).
- Catatan pesanan (mis. "tidak pedas") tercetak di struk.
- Kalau bahan tidak cukup, menu tidak bisa ditambah melebihi porsi tersedia, dan server menolak dengan pesan jelas (mis. *Bahan "Telur" tidak cukup*).
- Struk 58mm bisa dicetak lewat dialog print browser.

## 2. Transaksi
- Daftar transaksi per rentang tanggal (default hari ini), cari no. transaksi / pelanggan / meja, filter Selesai / Batal.
- Klik baris → lihat struk lengkap → **Cetak Ulang**.
- **Batalkan** (butuh izin Pembatalan, wajib isi alasan): transaksi ditandai batal, **bahan baku dikembalikan** ke stok, dan tidak dihitung di laporan. Data tidak dihapus supaya jejaknya tetap ada.

## 3. Produk / Menu (admin)
- Tambah/edit menu: foto, nama, kategori, harga jual, SKU, tampil di kasir on/off.
- **Resep per 1 porsi**: pilih bahan + jumlah. Langsung terlihat biaya tiap bahan, **HPP**, **laba per porsi**, dan **margin %** (hijau ≥ 50%, oranye ≥ 25%, merah < 25%).
- Tabel menu menampilkan HPP, margin, dan stok porsi tiap menu.
- **Kategori**: tambah, ganti nama, pilih ikon, hapus. 3 kategori pertama jadi tombol di kasir.
- Hapus menu tidak merusak riwayat transaksi (nama & harga disimpan di transaksi).

- Nama menu dan SKU tidak boleh kembar; menu + resep disimpan sekaligus (kalau gagal, tidak ada yang setengah tersimpan).

## 4. Stok Bahan Baku
Ringkasan: jumlah bahan, bahan menipis/habis, dan nilai persediaan (stok × modal).
Tiga aksi stok, semuanya tercatat di **Riwayat Stok**:
| Aksi | Kapan dipakai | Efek |
|---|---|---|
| **Masuk** | Habis belanja bahan | Stok bertambah. Jika total harga diisi, modal per satuan dihitung ulang (rata-rata tertimbang). |
| **Terbuang** | Bahan basi, tumpah, rusak | Stok berkurang, tercatat sebagai kerugian. |
| **Stok Opname** (admin) | Hitung fisik di dapur | Stok diset sesuai hitungan nyata; selisihnya tercatat. |

- Status otomatis: **Aman / Menipis / Habis** berdasarkan "batas menipis" tiap bahan.
- Lonceng di atas menampilkan bahan yang perlu dibeli.
- Riwayat mencatat: masuk, terjual (dari transaksi), terbuang, opname, dan pengembalian dari transaksi batal.
- **Stok tidak pernah minus** (dijaga database). Jumlah terbuang tidak boleh melebihi stok.
- Bahan baru dengan stok awal otomatis tercatat di riwayat sebagai "Stok awal". Edit bahan tidak bisa mengubah jumlah stok — harus lewat Masuk/Terbuang/Opname supaya tercatat.
- Satuan bahan tidak bisa diganti kalau sudah dipakai di resep (mencegah gram tertukar kg). Bahan yang masih dipakai menu aktif tidak bisa dinonaktifkan.

## 5. Pelanggan
- Tambah/edit/hapus pelanggan (nama, no. HP, catatan). Nomor HP dirapikan otomatis dan tidak boleh dobel.
- Otomatis terlihat jumlah kunjungan, total belanja, dan kapan terakhir datang. Ada kartu "Pelanggan terbaik".

## 6. Laporan (admin)
- Pilih periode: Hari ini, 7 hari, 30 hari, Bulan ini, atau tanggal bebas.
- **Penjualan bersih** (setelah diskon, sebelum pajak), **Laba kotor** (penjualan − modal bahan), jumlah transaksi, rata-rata per transaksi.
- Grafik penjualan harian, 10 menu terlaris, **penjualan per karyawan**, porsi metode pembayaran.
- **Riwayat kas**: semua sesi buka/tutup laci beserta selisihnya.
- **Export CSV** untuk dibuka di Excel / Google Sheets (lihat bagian *Export CSV* di bawah).

## Export CSV
Tombol **Export CSV** ada di Transaksi, Pelanggan, Stok, dan Laporan. Yang diexport selalu **sesuai tampilan/filter saat itu**:
| Halaman | Isi file |
|---|---|
| Transaksi | Transaksi di rentang tanggal + filter status (Semua/Selesai/Batal) yang dipilih |
| Pelanggan | Pelanggan yang tampil (ikut kolom cari) + jumlah kunjungan, total belanja, terakhir datang |
| Stok | Tab *Bahan Baku*: daftar bahan + status + nilai persediaan · Tab *Riwayat Stok*: hingga 5.000 catatan terbaru |
| Laporan | Semua transaksi di periode laporan + modal (HPP) & laba kotor per transaksi |

- Pemisah kolom titik koma (`;`), cocok untuk Excel berbahasa Indonesia; Google Sheets mengenalinya otomatis.
- Angka tanpa titik ribuan (bisa langsung dijumlah), desimal memakai koma, waktu dalam WIB.
- Aman: isian yang diawali `=`, `+`, `-`, `@` (mis. nama pelanggan `=HYPERLINK(...)`) diberi tanda kutip supaya tidak dijalankan sebagai rumus di Excel.

## 7. Pengaturan
- Profil toko (tampil di header & struk), tarif & default PPN, pesan di bawah struk.
- Daftar akun perangkat: ubah peran Admin/Kasir dan aktif/nonaktif (hanya dari perangkat admin; minimal harus ada 1 admin aktif). Akun baru dibuat lewat Supabase → Authentication → Add user, lalu otomatis muncul sebagai Kasir.
- **Log aktivitas** (lihat bagian di atas).

---

## Teknis singkat (untuk presentasi)
- **Frontend:** React + Vite + TypeScript, ikon lucide-react, routing react-router.
- **Backend:** Supabase (PostgreSQL + Auth + Storage).
- Logika penting dijalankan di database (fungsi PL/pgSQL) supaya aman & konsisten:
  - `buat_transaksi` – hitung harga dari database (bukan dari browser), cek & potong bahan, semua-atau-tidak-sama-sekali (atomik).
  - `batalkan_transaksi` – batal + kembalikan bahan.
  - `ubah_stok_bahan` – masuk / terbuang / opname + modal rata-rata.
  - `laporan` – ringkasan penjualan per periode (zona waktu WIB).
  - View `produk_stok` – menghitung HPP dan porsi tersedia tiap menu.
- **Aplikasi hanya bisa MEMBACA tabel.** Semua perubahan lewat 29 fungsi database yang memeriksa sesi & izin karyawan (`cek_izin`). Walau seseorang memakai API langsung, ia tidak bisa mengubah harga, stok, atau data lain tanpa izin.
- **Row Level Security** di semua 14 tabel; pengunjung tanpa login tidak bisa membaca apa pun.
- **Aturan data (constraint):** stok tidak minus, total = subtotal − diskon + pajak, kembalian benar, nomor transaksi unik per hari, pajak 0–100%.
- **Konkurensi:** baris bahan dikunci berurutan saat transaksi — diuji 20 kasir membayar bersamaan untuk stok yang hanya cukup 5 porsi: tepat 5 berhasil, 15 ditolak, stok berhenti di 0, nomor tetap urut.
- **Index** pada kolom yang sering dicari (tanggal, transaksi, riwayat stok) supaya tetap cepat saat data sudah puluhan ribu.
- **Cek kesehatan** `008`: 26 pemeriksaan keamanan & konsistensi data, semua OK — termasuk memastikan setiap tabel yang dibaca aplikasi punya izin baca.
