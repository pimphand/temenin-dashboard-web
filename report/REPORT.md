# Laporan Audit Keamanan — Temenin

## 1. Profil dan batas jalannya audit

| Butir | Nilai |
|---|---|
| Profil | `standard` (satu gelombang, dijalankan langsung oleh agen induk tanpa sub-agen pemburu/verifikator) |
| Cakupan | Seluruh repositori: `src/`, `db/`, `scripts/`, `test/`, `compose.yaml`, `Dockerfile` |
| Anggaran | Tidak ditetapkan |
| Sumber acuan | Worktree tanpa kontrol versi (bukan repositori git), jadi tidak ada commit yang bisa dikutip |
| Mode eksekusi | **Baca-saja terhadap sumber.** Tidak ada sandbox OS dengan jaringan terisolasi, environment allowlist, target read-only, dan batas CPU/memori/proses, sehingga tidak ada kode target yang dijalankan untuk bukti audit |
| Audit sebelumnya | Tidak ada. `report/` kosong sebelum run ini; `report.md` di akar proyek adalah dokumen produk, bukan ledger audit |
| Status | `complete` untuk apa yang bisa dibuktikan dari sumber; **tidak ada temuan `confirmed`** karena tidak ada eksekusi terbatas yang bisa dilakukan |

**Ini laporan parsial.** Empat kandidat berstatus `needs_validation` (tanpa tingkat keparahan), tiga kandidat ditolak dengan bukti sumber, dan enam unit cakupan selesai dibaca tanpa temuan yang bisa dilaporkan. Tidak ada kritikus cakupan independen yang dijalankan, jadi laporan ini tidak mengklaim cakupan bersih.

## 2. Ringkasan postur keamanan

Kontrol intinya kuat dan konsisten untuk ukuran prototipe ini: peran ditegakkan di middleware **dan** di setiap handler, sesi berupa token acak 32 byte yang hanya disimpan sebagai hash SHA-256, cookie `httpOnly` + `SameSite=Strict` + `Secure` di produksi, semua endpoint penulisan memeriksa `sameOrigin()`, PostgREST hanya mendengarkan di `127.0.0.1`, RLS aktif pada `customers`/`admins`/`orders`, dan RPC `SECURITY DEFINER` memaku `search_path`. Tidak ditemukan sink injeksi HTML, traversal path pada penyajian gambar, maupun IDOR pada pembatalan pesanan.

Yang tersisa adalah kelas yang tidak bisa dibuktikan tanpa menjalankan aplikasi: penguncian login admin yang berlaku per email, pemeriksaan "satu pesanan aktif" yang tidak diserialisasi, pembatas laju geocoder yang dipakai bersama, dan batas ukuran unggahan yang baru berlaku setelah body dibaca.

## 3. Temuan terkonfirmasi

Tidak ada. Tidak ada satu pun kandidat yang bisa dibuktikan sampai tingkat eksekusi terbatas yang disyaratkan, sehingga tidak ada catatan `confirmed` dan tidak ada tingkat keparahan yang diberikan.

## 4. Rincian temuan terkonfirmasi

Tidak ada. `FINDINGS-DETAIL.md` menjelaskan mengapa berkas itu kosong.

## 5. Perlu validasi (tanpa tingkat keparahan)

| Judul | Jejak sumber | Penghalang | Langkah berikutnya |
|---|---|---|---|
| Lockout admin per email dapat menutup satu-satunya jalur login | `src/pages/api/auth/admin/login.js:16` → `db/migrations/0001_temenin_auth.sql:363` | Butuh instans berjalan untuk mengamati 429 berulang; email admin produksi tidak diketahui | Kirim lima login salah untuk satu email admin uji di sandbox, lalu coba login benar |
| Dua pesanan aktif dapat tercipta lewat pengiriman bersamaan | `src/pages/api/customer/orders/index.js:58` → `db/migrations/0017_single_active_customer_order.sql:27,53` | Butuh dua transaksi paralel ke database | Dua panggilan `create_customer_order` bersamaan untuk satu customer uji, lalu hitung pesanan non-final |
| Pembatas satu permintaan per detik geocoder dapat dilewati permintaan paralel | `src/pages/api/customer/reverse-geocode.js:7` → `src/lib/geocode.js:22,24,38` | Butuh stub geocoder dan eksekusi aplikasi | Lima POST paralel ke stub loopback, ukur jarak waktu antar permintaan keluar |
| Batas 5 MB unggahan berlaku setelah body multipart dibaca | `src/pages/api/admin/partners/index.js:39` → `src/lib/partner-image.js:29,44` | Butuh pengukuran memori proses | Kirim multipart 50 MB dengan sesi admin uji di bawah batas memori eksplisit |

Detail lengkap, termasuk rencana validasi lokal dan pemeriksaan sisi pemilik, ada di `NEEDS-VALIDATION.md`.

### Status pasca-perbaikan (11 Desember 2026)

Keempat petunjuk di atas sudah diperbaiki di kode dan diterapkan ke database dev setelah audit ini selesai, sehingga catatan di `findings.json` tetap menjadi snapshot run audit, bukan status kode saat ini:

| Petunjuk | Perbaikan |
|---|---|
| Lockout admin per email | Migrasi `0022`: `admin_login_attempts` berkunci per `(email, source)`; `lookup_admin_password(text, text)` menerima sumber dari `context.clientAddress`, jadi penyerang hanya mengunci sumbernya sendiri |
| Dua pesanan aktif | Migrasi `0022`: indeks unik parsial `production_orders_one_active_per_customer_idx` plus `pg_advisory_xact_lock` per customer di `create_customer_order`; route memetakan `23505` ke 409 `order_pending` |
| Throttle geocoder | `throttle()` kini mengantrekan panggilan sehingga jarak antar permintaan keluar minimal 1 detik; kuota 12 permintaan/menit per customer dengan respons 429 `rate_limited` |
| Batas unggahan | `readPartnerSubmission` membaca body secara bertahap maksimal 5,25 MB dan mengembalikan 413 sebelum multipart diparse |

Verifikasi yang dijalankan: `npm test` 52/52 lulus (termasuk uji serialisasi geocoder, kuota per customer, dan penolakan body unggahan berlebih), `npm run build` sukses, migrasi `0022` diterapkan, serta probe SQL menunjukkan sumber kedua tetap bisa login setelah sumber pertama terkunci. Uji beban paralel terhadap database dan server HTTP sungguhan belum dijalankan.

## 6. Catatan pengerasan dan pola yang sudah baik

Pengerasan (bukan temuan, tidak ada pelanggaran batas yang terbukti):

1. **View dengan hak pemilik.** `temenin_api.customer_orders` dan `temenin_api.admin_production_order_details` memakai `security_barrier` tanpa `security_invoker`, sehingga berjalan sebagai `temenin_owner` dan melewati RLS; isolasi bergantung sepenuhnya pada predikat `WHERE` di view dan pada `GRANT` yang sempit. `admin_production_orders` sudah memakai `security_invoker = true`; menyeragamkan pola itu akan membuat isolasi tidak bergantung pada satu klausa.
2. **Pembatas laju global.** `src/lib/geocode.js` memakai satu anggaran untuk semua customer. Pembatas per akun (mis. hitungan per `customer_id` per menit) akan membuat penyalahgunaan oleh satu akun tidak memengaruhi akun lain.
3. **Kunci login per email.** Menambahkan dimensi per sumber (IP atau sidik jari sesi) di samping email akan mempertahankan proteksi brute force tanpa memberi penyerang tombol "matikan admin".
4. **Batas body.** Menolak `Content-Length` di atas ambang sebelum `request.formData()` akan membuat batas 5 MB benar-benar membatasi memori.
5. **Serialisasi invariant pesanan.** Indeks unik parsial pada `temenin_api.orders (customer_id)` untuk status non-final, atau `pg_advisory_xact_lock` seperti pada RPC OTP dan transaksi keuangan, akan menutup celah balapan tanpa mengubah API.

Pola yang sudah baik dan layak dipertahankan:

- Perbandingan kata sandi memakai `timingSafeEqual` dengan hash dummy saat akun tidak ada, sehingga waktu respons tidak membocorkan keberadaan akun.
- OTP disimpan sebagai HMAC-SHA256 dengan `OTP_PEPPER`, dibatasi 5 permintaan per jam, 5 percobaan per tantangan, dan selalu dijawab 202 dengan pesan yang sama.
- Semua endpoint penulisan memeriksa `sameOrigin()`; cookie `SameSite=Strict` membuat CSRF lintas situs tidak membawa sesi.
- Unggahan gambar: nama acak 48 heksadesimal, `O_EXCL`, cek magic byte, dan penyajian dengan `nosniff` + `CSP: sandbox`.
- `SECURITY DEFINER` selalu memaku `search_path`, dan `temenin_demo` dicabut dari semua peran aplikasi.
- Tidak ada satu pun sink `innerHTML`/`set:html` di `src/`; tabel admin memakai `textContent`.

## 7. Ringkasan cakupan

Dari `coverage-ledger.json` (10 unit, semuanya divalidasi):

| Status | Jumlah | Unit |
|---|---|---|
| `covered` | 6 | isolasi pesanan customer, injeksi/rendering, penyajian gambar unggahan, laporan mitra, gerbang peran middleware, alur OTP customer |
| `candidate` | 4 | login admin, pembuatan pesanan, reverse geocoding, unggahan mitra |
| `blocked` | 0 | — |
| `deferred` | 0 | — |
| `out_of_scope` | 0 | — |

Catatan cakupan:

- Tidak ada unit `deferred` atau `out_of_scope`; seluruh permukaan yang terlihat di sumber masuk cakupan.
- Tidak ada kritikus cakupan independen dan tidak ada verifikator independen per catatan, karena run ini dijalankan satu agen tanpa eksekusi. Karena itu tidak ada klaim cakupan bersih dan tidak ada catatan `confirmed`.
- Tiga klaim yang ditolak tetap disimpan di `findings.json` (`temenin/customer-cancel-idor`, `temenin/upload-path-traversal`, `temenin/xss-rendered-order-text`) agar run berikutnya tidak mengulang klaim yang sama tanpa bukti baru.
- Fakta deployment yang tidak ada di repositori dan tetap terbuka: batas body dan pembatas laju di reverse proxy, keterjangkauan PostgREST dari luar host, daftar email admin, serta penyedia SMTP dan geocoder.
