# Temuan yang Perlu Validasi — Temenin

Empat petunjuk berikut berasal dari sumber dan **belum terbukti** karena audit ini tidak menjalankan kode target. Tidak ada tingkat keparahan yang diberikan. Jangan memperlakukannya sebagai kerentanan terkonfirmasi.

> **Status 11 Desember 2026:** keempat petunjuk sudah diperbaiki (migrasi `0022`, pembatas geocoder, dan batas body unggahan). Isi di bawah tetap menggambarkan kondisi saat audit. Lihat "Status pasca-perbaikan" di `REPORT.md` untuk pemetaan perbaikan dan verifikasi yang sudah dijalankan; pengukuran runtime terhadap server dan database hidup masih belum dilakukan.

---

## 1. Lockout admin per email dapat menutup satu-satunya jalur login

**Batas:** pengunjung tanpa autentikasi → login admin.
**Dugaan akar masalah:** `lookup_admin_password` menghitung percobaan per email dan mengunci email itu selama 15 menit setelah lima kegagalan; route login memetakan hasil itu menjadi 429 tanpa dimensi per sumber.

Jejak sumber:

1. `src/pages/api/auth/admin/login.js:16` — POST publik memanggil `lookup_admin_password` dengan email yang dinormalisasi.
2. `db/migrations/0001_temenin_auth.sql:362` — `attempt_count >= 5` memicu penguncian.
3. `db/migrations/0001_temenin_auth.sql:363` — `locked_until = now() + interval '15 minutes'` untuk email tersebut.
4. `db/migrations/0001_temenin_auth.sql:361` — selama terkunci, semua permintaan mengembalikan `allowed=false`.
5. `src/pages/api/auth/admin/login.js:17` — `allowed=false` menjadi `429 rate_limited`.
6. `db/migrations/0001_temenin_auth.sql:356` — jendela direset setelah 15 menit, sehingga penguncian bisa diulang.

**Penghalang:** tidak ada sandbox eksekusi, jadi penguncian belum diamati; email admin produksi dan topologi akses tidak terlihat dari repositori.

**Rencana validasi lokal:** jalankan instans dengan database uji di sandbox, kirim lima POST `/api/auth/admin/login` dengan kata sandi salah untuk satu email admin uji, lalu satu permintaan dengan kata sandi benar; catat status pada permintaan keenam.

**Pemeriksaan sisi pemilik:** pastikan apakah `admin_login_attempts` dipakai bersama seluruh instans dan apakah ada prosedur reset manual untuk operator.

---

## 2. Dua pesanan aktif dapat tercipta lewat pengiriman bersamaan

**Batas:** customer terautentikasi → invariant "satu pesanan aktif".
**Dugaan akar masalah:** pemeriksaan `EXISTS` dan `INSERT` berjalan sebagai pernyataan terpisah tanpa kunci, indeks unik, atau isolasi serializable.

Jejak sumber:

1. `src/pages/api/customer/orders/index.js:58` — setiap pengajuan memanggil RPC `create_customer_order`.
2. `db/migrations/0017_single_active_customer_order.sql:27` — `EXISTS` pesanan non-final diperiksa.
3. `db/migrations/0017_single_active_customer_order.sql:52` — `INSERT ... RETURNING` dijalankan setelahnya.
4. `db/migrations/0002_demo_content.sql:239` — tidak ada indeks unik yang menolak pesanan aktif kedua.

**Penghalang:** pembuktian memerlukan dua transaksi paralel ke database hidup; dampak bergantung pada asumsi UI/admin tentang tepat satu pesanan aktif.

**Rencana validasi lokal:** di sandbox dengan database uji, jalankan `select temenin_api.create_customer_order(...)` dari dua koneksi untuk customer uji yang sama secara bersamaan, lalu hitung pesanan non-final milik customer itu.

---

## 3. Pembatas satu permintaan per detik geocoder dapat dilewati permintaan paralel

**Batas:** customer terautentikasi → kuota layanan geocoder pihak ketiga.
**Dugaan akar masalah:** `throttle()` membaca dan menulis timestamp modul tanpa antrean, sehingga panggilan bersamaan melihat nilai lama yang sama; tidak ada batas per akun.

Jejak sumber:

1. `src/pages/api/customer/reverse-geocode.js:7` — route memvalidasi origin dan rentang koordinat.
2. `src/pages/api/customer/reverse-geocode.js:8` — tidak ada hitungan permintaan per customer.
3. `src/lib/geocode.js:22` — jeda dihitung dari `lastRequestAt` tanpa memesan slot.
4. `src/lib/geocode.js:24` — `lastRequestAt` diperbarui setelah menunggu, bukan sebelum.
5. `src/lib/geocode.js:38` — permintaan keluar dikirim ke geocoder.

**Penghalang:** perlu stub geocoder dan eksekusi aplikasi; kebijakan penyedia dan pembatas di reverse proxy tidak terlihat.

**Rencana validasi lokal:** jalankan server dengan `GEOCODER_URL` menuju stub loopback yang mencatat waktu setiap permintaan, kirim lima POST paralel dari satu sesi customer, lalu periksa jarak waktu antar permintaan.

**Pemeriksaan sisi pemilik:** konfirmasi apakah reverse proxy membatasi laju `/api/customer/reverse-geocode` dan berapa kuota penyedia geocoder yang disepakati.

---

## 4. Batas 5 MB unggahan berlaku setelah body multipart dibaca

**Batas:** admin terautentikasi → memori proses bersama.
**Dugaan akar masalah:** `request.formData()` membaca seluruh body sebelum `file.size` dibandingkan dengan batas.

Jejak sumber:

1. `src/pages/api/admin/partners/index.js:39` — route menerima multipart dari admin.
2. `src/lib/partner-image.js:29` — `request.formData()` mematerialkan seluruh payload.
3. `src/lib/partner-image.js:44` — batas 5 MB baru dibandingkan setelah body tersedia.
4. `src/lib/partner-image.js:46` — `arrayBuffer()` menyalin isi berkas ke memori sebelum batas dicek ulang.

**Penghalang:** pengukuran memori memerlukan eksekusi proses dengan batas resource; batas body di platform hosting tidak terlihat.

**Rencana validasi lokal:** jalankan aplikasi dengan batas memori eksplisit di sandbox, kirim multipart 50 MB ke `/api/admin/partners` memakai sesi admin uji, catat puncak memori proses.

**Pemeriksaan sisi pemilik:** periksa batas ukuran body pada reverse proxy atau load balancer di depan aplikasi.
