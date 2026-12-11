# Rencana Pemisahan Halaman Admin dan Customer

## Kondisi yang Ditemukan

- Repository sudah menggunakan Astro dengan adapter Node standalone.
- Prototipe satu file `temenin.html` berisi akun, mitra, ulasan, pesanan, pembayaran, notifikasi, dan interaksi lokal fiktif. File tersebut dan pemakaiannya telah dihapus. Konten terstruktur dari salinan sumber dikonversi menjadi seed eksplisit di schema terisolasi `temenin_demo`; aplikasi tidak membacanya.
- PostgreSQL yang diperiksa adalah milik aplikasi lain dan berada pada jaringan Docker `postgres18_network`. Tidak ditemukan schema Temenin atau layanan PostgREST pada saat pemeriksaan.
- Migrasi autentikasi Temenin tersedia sebagai SQL aditif, tetapi belum dijalankan. Tidak ada record database yang dihapus atau diubah.
- Migrasi `0002_demo_content.sql` dan seed idempoten tersedia. Seed mencakup data prototipe terstruktur, termasuk gambar dan record pesanan fiktif; tidak pernah dijalankan otomatis dan tidak diberi akses ke role PostgREST.
- `npm run db:migrate` dan `npm run db:seed` membaca konfigurasi `.env`; migrasi mencatat filename dan checksum agar tidak diterapkan ulang.
- `.env` lokal berisi konfigurasi non-kosong untuk origin, koneksi PostgREST, SMTP, rahasia, dan batas OTP. Nilainya tidak dicetak atau digunakan untuk mengakses layanan.
- Halaman customer dan admin kini menampilkan empty state sampai sumber data operasional disetujui dan dikonfigurasi.

## Sasaran dan Implementasi

- Customer dan admin memiliki halaman login OTP, cookie sesi server-side, serta endpoint yang berbeda.
- Akun disimpan terpisah pada tabel `customers` dan `admins`; admin hanya masuk setelah provisioning operator.
- Middleware membaca sesi dan membatasi route/API menurut role. Endpoint akun memeriksa role lagi, sedangkan PostgREST memakai role dan kebijakan database untuk akses data.
- OTP satu kali disimpan sebagai HMAC, memiliki kedaluwarsa, batas percobaan, dan batas pengiriman ulang. Sesi menggunakan token acak pada cookie HttpOnly dan hanya hash token disimpan di database. Cookie menjadi Secure pada mode produksi.
- Astro memanggil PostgREST dari server. Adapter Node standalone dan Dockerfile sudah tersedia.
- Tampilan admin menggunakan komponen shadcn-vue button, alert-dialog, table, dan pola Sidebar 07. Integrasi Vue/Tailwind hanya dipakai pada UI admin; endpoint backend tetap menggunakan JavaScript Astro.
- Compose menyediakan aplikasi dan API PostgREST pada jaringan Docker eksternal yang diperiksa. Compose tidak mendefinisikan PostgreSQL atau volume database.
- Data seed hanya untuk database pengembangan/non-produksi. Status pesanan dan label pembayaran seed tidak menjadi aturan transaksi produksi.

## Keputusan dan Konfigurasi yang Belum Ada

- Kepastian bahwa database target pada URI lokal memang disetujui untuk Temenin, nama DNS service PostgreSQL yang dapat dijangkau pada jaringan, persetujuan operator/authenticator, migrasi, dan backup.
- Belum ada schema layanan, mitra, atau pesanan yang disetujui; karena itu fitur operasional dan akses data terkait belum dibuat.
- Identitas dan validitas penyedia email dari SMTP lokal, serta verifikasi pengiriman OTP.
- Kepastian `APP_ORIGIN` terhadap domain publik, TLS reverse proxy, alamat bind VPS, serta prosedur deployment dan observabilitas.
- Proses provisioning admin pertama yang disepakati.
- Persetujuan kebijakan default OTP/sesi: masa OTP 300 detik, jeda kirim ulang 60 detik, maksimal 5 percobaan, maksimal 5 permintaan per jam, dan sesi 7 hari. `.env` lokal memiliki nilai terisi; nilai rahasianya tidak ditampilkan dan kebijakan efektif belum diverifikasi.

Nilai rahasia serta alamat provider/database sengaja dibiarkan kosong pada `.env.example`. Jangan mengisi dengan alamat perkiraan atau menjalankan migrasi pada database yang belum disetujui.

## Langkah Sebelum Produksi

1. Tentukan target database, periksa konflik schema/role dan backup, lalu minta operator meninjau serta menjalankan migrasi.
2. Sediakan koneksi PostgREST pada jaringan yang disetujui, lalu konfigurasikan rahasia server melalui `.env` yang tidak dilacak Git.
3. Pilih penyedia email dan isi konfigurasi SMTP. Uji OTP customer serta admin dengan akun yang diprovisikan.
4. Sepakati dan provision admin pertama melalui proses operator.
5. Sepakati model data serta sumber layanan/pesanan sebelum membangun fitur operasional.
6. Konfigurasikan domain/TLS pada infrastruktur VPS yang sudah ada, lalu deploy aplikasi dan verifikasi sesi serta penolakan akses lintas role.

## Kriteria Selesai Produksi

- Alur customer dan admin memakai OTP email, sesi server-side, tabel terpisah, dan akses data sesuai role.
- Route serta endpoint menolak request tanpa sesi atau dengan role yang salah.
- Aplikasi berjalan di Docker pada VPS menggunakan database dan jaringan yang disetujui, tanpa membuat ulang database.
- Tidak ada record lama yang dihapus tanpa identifikasi asal yang aman; aplikasi tidak menggunakan data statis sebagai data operasional.
- Penyedia email, domain/TLS, provisioning admin, schema operasional, backup, dan kebijakan batas OTP telah dikonfirmasi.

## Referensi

- [Astro middleware](https://docs.astro.build/en/guides/middleware/) · [Astro Node adapter](https://docs.astro.build/en/guides/integrations-guide/node/)
- [shadcn-vue Sidebar 07](https://www.shadcn-vue.com/view/sidebar-07) · [shadcn-vue Login 02](https://www.shadcn-vue.com/view/login-02)
- [Docker Compose networking](https://docs.docker.com/compose/how-tos/networking/) · [PostgREST](https://docs.postgrest.org/en/latest/)
