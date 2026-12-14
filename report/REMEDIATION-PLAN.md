# Rencana Perbaikan Berurutan — Temenin

> **Snapshot historis, bukan panduan operasional aktif.** Rencana ini ditulis 11 Desember 2026 dan merujuk migration `0022`, `0023`, serta `db:apply-0022` yang sudah dikeluarkan dari runner. Database dalam workspace kini dibangun dari `db/migrations/0001_consolidated_baseline.sql`; ikuti bagian Database di `README.md` untuk skema dan perintah terkini. Catatan audit di bawah dipertahankan sebagai histori.

Disusun 11 Desember 2026, setelah audit sumber dan pengerasan `0022`. Urutan dipilih berdasarkan **ketergantungan teknis**, bukan hanya tingkat risiko: beberapa langkah tidak berguna jika dikerjakan lebih dulu.

Status yang terverifikasi: perbaikan kode ada di worktree, `npm test` 52/52 lulus, `npm run build` sukses, dan migrasi `0022` sudah diterapkan ke database **dev**. Status produksi tidak dapat diperiksa dari repositori; jangan menganggapnya sudah berubah.

## Prasyarat

1. Jendela perubahan yang disetujui pemilik layanan, karena langkah 1 dan 3 menyentuh login admin.
2. Backup database yang **sudah diuji bisa dipulihkan** (bukan sekadar dibuat).
3. Akses ke konfigurasi reverse proxy/load balancer untuk langkah 2 dan 5.
4. Keputusan pemilik data untuk pesanan duplikat, jika ada (langkah 1).
5. Konfirmasi siapa yang boleh menjalankan migrasi dan rollback.

Perkiraan: **S** ≤ 30 menit, **M** ≤ setengah hari, **L** > setengah hari.

## Ringkasan urutan

| # | Langkah | Ketergantungan | Perkiraan | Risiko jika dilewati |
|---|---|---|---|---|
| 1 | Backup, cek duplikat, terapkan migrasi `0022` | Prasyarat 2 dan 4 | S | Indeks dan fungsi baru tidak ada; perbaikan tidak berlaku |
| 2 | Pastikan IP asli klien sampai ke aplikasi | Setelah 1 (bisa sebelum 1 untuk konfigurasi proxy) | S–M | Lockout per sumber runtuh menjadi lockout global |
| 3 | Deploy build aplikasi baru | Setelah 1 (wrapper `0023` memungkinkan deploy terpisah) | S | Login admin 503 setelah migrasi (lihat catatan di langkah 1) |
| 4 | Uji asap produksi | Setelah 3 | S | Perbaikan tidak terbukti bekerja di lingkungan nyata |
| 5 | Batas body dan rate limit di reverse proxy | Bisa paralel dengan 1–4 | S | Unggahan besar dan geocoding tetap membebani proses |
| 6 | `security_invoker` pada view pesanan | Setelah 3 stabil | M | Isolasi data bergantung pada satu klausa `WHERE` |
| 7 | Tutup catatan `needs_validation` di laporan audit | Setelah 4 dan 6 | S | Laporan tetap menyatakan temuan belum tervalidasi |

---

## 1. Backup, cek duplikat, terapkan migrasi `0022`

**Mengapa pertama:** kode baru memanggil `temenin_api.lookup_admin_password(p_email, p_source)`, dan fungsi dua argumen hanya ada setelah migrasi. Karena itu **database dulu, aplikasi kemudian**, dalam satu jendela perubahan.

**Peringatan urutan yang mudah terlewat:** migrasi ini juga `DROP FUNCTION temenin_api.lookup_admin_password(text)`. Artinya build **lama** yang masih berjalan langsung kehilangan RPC-nya dan login admin menjadi 503 (`auth_unavailable`) sampai build baru naik. Ada dua cara:

- **Opsi A (disarankan):** jalankan migrasi lalu deploy build baru dalam satu jendela ±10 menit, dengan admin tidak login selama jendela itu.
- **Opsi B (jika tidak boleh ada downtime):** sudah tersedia sebagai migrasi `0023_legacy_admin_login_wrapper.sql`. Wrapper `lookup_admin_password(p_email text)` memanggil versi dua argumen dengan sumber tetap `legacy-build`. Terapkan `0022` dan `0023` bersamaan, lalu deploy build baru tanpa batas waktu ketat. Percobaan salah dari build lama hanya mengunci bucket `legacy-build`, tidak pernah mengunci sumber build baru. Setelah semua instans menjalankan build baru, hapus wrapper lewat migrasi berikutnya (`0023_legacy_admin_login_wrapper.down.sql` atau migrasi baru).

**Skrip operator:** `npm run db:apply-0022 -- --yes` menjalankan langkah 1–4 di bawah (backup ke `backups/`, cek duplikat, migrasi, verifikasi PostgREST) dan berhenti dengan kode 2 bila ada duplikat. Tanpa `--yes` skrip hanya memeriksa keadaan. Tambahkan `--docker <container>` bila `pg_dump` tidak terpasang di host tetapi container PostgreSQL lokal melayani database yang sama.

**Langkah:**
1. Backup database (skema `temenin_api`, `temenin_private`, `temenin_meta`, `temenin_demo`) dan uji restore ke database sementara.
2. Periksa duplikat pesanan aktif:
   `SELECT customer_id, count(*) FROM temenin_api.orders WHERE status NOT IN ('selesai','ditolak_admin','dibatalkan_customer') GROUP BY 1 HAVING count(*) > 1;`
   Jika ada, putuskan bersama pemilik data pesanan mana yang dipertahankan; sisanya ubah ke status final lewat alur admin, jangan `UPDATE` manual tanpa persetujuan. Migrasi berjalan dalam satu transaksi, jadi kegagalan indeks akan membatalkan seluruh migrasi, bukan menyisakan keadaan setengah jadi.
3. Jalankan `npm run db:migrate` dengan kredensial produksi.
4. Pastikan PostgREST memuat signature baru (ganti host/port sesuai PostgREST produksi):
   `curl -s http://127.0.0.1:4323/rpc/lookup_admin_password -X POST -H 'content-type: application/json' -d '{"p_email":"x@y.z","p_source":"127.0.0.1"}'`
   Jawaban `42501 permission denied` berarti fungsi ditemukan (benar); `PGRST202` berarti skema belum ter-reload.
5. Catat nama migrasi dan waktu eksekusi untuk laporan. `scripts/db.mjs` membungkus setiap migrasi dan pencatatan ledger dalam satu transaksi, jadi migrasi yang gagal tidak meninggalkan indeks atau fungsi setengah jadi.

**Kriteria selesai:** `0022` tercatat di `temenin_meta.schema_migrations`; indeks `production_orders_one_active_per_customer_idx` ada; signature dua argumen terdaftar; tidak ada duplikat pesanan aktif.

**Pembatalan:** `0022_hardening_login_order_upload.down.sql` tersedia, tetapi hanya sah jika build aplikasi lama juga dikembalikan. Rollback setelah build baru naik akan mematahkan login lagi.

---

## 2. Pastikan IP asli klien sampai ke aplikasi

**Mengapa sebelum uji:** lockout memakai `context.clientAddress`, yaitu alamat socket. Di balik satu reverse proxy, semua permintaan tampak dari IP proxy, sehingga penyerang dan admin berbagi sumber dan penguncian kembali global.

**Langkah:**
1. Tentukan topologi: aplikasi diakses langsung atau lewat proxy/load balancer.
2. Jika lewat proxy, konfigurasikan proxy mengirim `X-Forwarded-For` dan batasi siapa yang boleh menghubungi aplikasi.
3. Ubah pembacaan sumber agar memakai header tersebut **hanya** jika koneksi berasal dari proxy tepercaya (daftar alamat proxy dari konfigurasi); jangan menerima header dari klien mana pun.
4. Pertahankan cadangan `unknown` jika header tidak ada.
5. Masukkan perubahan ini ke build yang di-deploy di langkah 3.

**Kriteria selesai:** dua klien dari jaringan berbeda menghasilkan `source` berbeda di `temenin_private.admin_login_attempts`; header `X-Forwarded-For` palsu yang dikirim langsung ke aplikasi tidak mengubah `source`.

---

## 3. Deploy build aplikasi

**Mengapa dalam jendela yang sama dengan 1:** build memuat panggilan RPC dua argumen, throttle geocoder terserialisasi, kuota per customer, batas body unggahan, dan (jika dikerjakan) pembacaan IP proxy.

**Langkah:** `npm run build`, deploy artefak, jalankan migrasi bila belum (urutan: migrasi → deploy), lalu pastikan tidak ada env baru yang dibutuhkan.

**Kriteria selesai:** halaman termuat; login admin dengan kata sandi benar mengembalikan 200; log tidak menampilkan `auth_unavailable`.

---

## 4. Uji asap produksi

**Mengapa sekarang:** baru di sini perbaikan bisa dinyatakan bekerja, bukan sekadar terpasang. Gunakan akun dan customer uji, bukan data pelanggan.

**Skenario:**
1. **Lockout:** lima login salah untuk email admin uji dari satu jaringan → percobaan keenam 429; login benar dari jaringan lain tetap berhasil. Periksa `temenin_private.admin_login_attempts` menunjukkan dua `source` berbeda.
2. **Pesanan ganda:** dua pengiriman bersamaan untuk satu customer uji → satu 201 dan satu 409 `order_pending`; hitung pesanan non-final = 1.
3. **Unggahan:** unggahan 50 MB dengan sesi admin uji → 413 `image_too_large`; puncak memori proses tidak naik sebesar body.
4. **Geocoder:** lima permintaan paralel → jarak permintaan keluar ≥1 detik; permintaan ke-13 dalam satu menit → 429 `rate_limited`.

**Kriteria selesai:** keempat skenario sesuai harapan; tidak ada `source` kosong; tidak ada error 5xx di log selama uji.

---

## 5. Batas body dan rate limit di reverse proxy

**Mengapa bisa paralel:** lapisan pertahanan tambahan, bukan pengganti perbaikan aplikasi.

**Langkah:** batasi body untuk `/api/admin/partners*` (mis. 6 MB, di atas batas aplikasi 5,25 MB agar 413 tetap berasal dari aplikasi) dan batasi laju `/api/customer/reverse-geocode` serta `/api/auth/admin/login` per IP.

**Kriteria selesai:** permintaan melebihi batas ditolak proxy sebelum mencapai aplikasi; balasan untuk unggahan yang sedikit melebihi batas tetap JSON 413 dari aplikasi.

---

## 6. `security_invoker` pada view pesanan

**Mengapa setelah 3 stabil:** perubahan isolasi data perlu uji dua akun, dan tidak mendesak selama klausa `WHERE` view benar. Tetap penting karena isolasi kini bergantung pada satu klausa, bukan pada RLS.

**Langkah:**
1. Migrasi baru: buat ulang `temenin_api.customer_orders` dan `temenin_api.admin_production_order_details` dengan `security_invoker = true` (pola `admin_production_orders`).
2. Periksa hak tabel dasar: `temenin_customer` sudah punya `SELECT` penuh pada `temenin_api.orders`, `temenin_admin` juga; pastikan kolom yang dipilih view tetap tercakup setelah perubahan.
3. Uji dengan `SET ROLE` dan klaim subjek customer A: view hanya mengembalikan pesanan A; admin tetap melihat semua; `/mitra/laporan` tidak berubah.

**Kriteria selesai:** dengan peran customer A, view mengembalikan nol baris untuk pesanan B; halaman admin dan laporan mitra berperilaku sama seperti sebelumnya.

---

## Catatan: menghapus wrapper setelah deploy stabil

Wrapper `0023` hanya untuk masa transisi. Setelah semua instans menjalankan build baru dan langkah 4 lulus, buat migrasi yang menjalankan `DROP FUNCTION temenin_api.lookup_admin_password(text)` (isi `0023_legacy_admin_login_wrapper.down.sql`), lalu verifikasi PostgREST tidak lagi menyediakan signature satu argumen. Jangan menghapus wrapper sebelum itu: build lama akan kembali mendapat 503.

---

## 7. Tutup catatan audit

**Langkah:** setelah langkah 4 dan 6, simpan bukti pengamatan (status HTTP, keluaran query, puncak memori), lalu perbarui `report/findings.json` dan `report/REPORT.md` sesuai aturan skill: catatan hanya boleh menjadi `confirmed` bila bukti eksekusi memenuhi syarat; jika tidak, perbarui deskripsi dan rencana validasinya. Jalankan ulang `validate-findings.cjs` dan `validate-coverage-ledger.cjs`.

**Kriteria selesai:** setiap catatan punya status akhir yang didukung bukti, dan kedua validator lulus.

---

## Yang tidak perlu dikerjakan sekarang

- CAPTCHA atau MFA admin: belum ada bukti penyalahgunaan, dan lockout per sumber menutup jalur yang ditemukan.
- Mengganti penyedia geocoder: kuota per customer dan serialisasi sudah membatasi beban.
- Menambah dependensi baru: semua perbaikan memakai pustaka yang sudah ada.
