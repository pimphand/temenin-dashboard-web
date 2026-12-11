# Laporan RYUX — Poles Beranda dan Login Customer

## Lingkup dan keputusan

Perubahan ini memoles alur customer yang sudah ada. Palet biru Temenin, bingkai mobile di desktop, bagian publik, navigasi, empty state, verifikasi OTP, dan sesi tetap dipertahankan.

| # | Temuan dari kode | Sebelum | Sesudah | Dampak |
|---|---|---|---|---|
| 1 ✓ | `/` dan `/login` menggandakan kerangka serta gaya navigasi | Markup dan CSS terpisah | Keduanya memakai `src/layouts/CustomerShell.astro` | Perubahan pada header dan navigasi konsisten di kedua halaman. |
| 2 ✓ | Masuk dan daftar memakai satu form dengan nama opsional | Nama bisa ikut terkirim saat masuk | Masuk hanya mengirim email; Daftar mewajibkan nama | Isi request sesuai tujuan pengguna dan kontrak API yang tersedia. |
| 3 ✓ | Beberapa target sentuh lebih kecil dari panduan 44 px | Tombol header 38 px; CTA 42 px | Tombol header dan CTA minimal 44 px | Kontrol lebih mudah disentuh. |
| 4 ✓ | Pesan gagal OTP dan cara pulih masih umum | Pesan gagal generik; tidak ada cara kembali mengubah email | Pesan sesuai respons, kirim ulang, dan “Ganti email atau tujuan” | Pengguna dapat melanjutkan tanpa mengisi ulang halaman. |
| 5 ✓ | Error endpoint tidak menjelaskan penyebabnya di log server | Semua kegagalan hanya menghasilkan 503 generik | Log hanya menyebut kategori error; tidak mencatat alamat, URL, atau secret | Pemilik dapat menemukan konfigurasi yang gagal tanpa membocorkan data sensitif. |
| 6 ✓ | Form lokal ditolak karena `APP_ORIGIN` berbeda dari origin yang dipakai | Pemeriksaan same-origin selalu bergantung pada `APP_ORIGIN` | Saat development, origin dicocokkan dengan URL request; production tetap memakai `APP_ORIGIN` | Form localhost bisa melewati pemeriksaan CSRF tanpa melonggarkan pemeriksaan production. |
| 7 ✓ | Pesan sukses OTP customer menyebut email harus memenuhi syarat | “Jika email memenuhi syarat, kode OTP akan dikirim.” | “Permintaan kode OTP diterima. Periksa kotak masuk email Anda.” | Status memberi langkah berikut tanpa mengungkap apakah akun terdaftar. |
| 8 ✓ | Email OTP hanya berupa satu kalimat teks | Kode dan masa berlaku tanpa hierarki visual | Template HTML dengan versi teks biasa, kode sebagai fokus, dan masa berlaku dalam menit | Email lebih mudah dipindai dan tetap terbaca di klien yang tidak merender HTML. |
| 9 ✓ | Jeda OTP hanya satu nilai dan batas per jam bisa dinaikkan sampai 20 | Jeda tetap 60 detik; batas dikonfigurasi sampai 20 | Database menunggu 60, 180, lalu 300 detik; batas keras 5 per jam per role/email | Request berulang dan paralel ke alamat yang sama ditahan oleh advisory lock dan riwayat challenge. |

### Keputusan alur login

Mode Masuk hanya mengirim `{ email }` ke `/api/auth/customer/request`. Mode Daftar menampilkan nama wajib dan mengirim `{ email, name }`; endpoint yang sudah ada memakai nama untuk membuat challenge registrasi. Pengiriman serta verifikasi OTP tetap memakai endpoint backend yang ada.

## Rencana uji usability manual

Jalankan setelah aplikasi dinyalakan lokal. Untuk uji kualitatif, libatkan lima customer dan tanyakan Single Ease Question setelah setiap tugas; catat System Usability Scale setelah sesi. Gunakan alamat email uji yang disetujui peserta.

1. Customer lama ingin membuka akunnya. Berhasil jika ia mengirim email saja, menerima OTP, memverifikasinya, lalu tiba di `/`.
2. Customer baru ingin membuat akun. Berhasil jika ia memilih Daftar, mengisi nama dan email, memverifikasi OTP, lalu tiba di `/`.
3. Customer memasukkan kode yang salah atau kedaluwarsa. Berhasil jika email tetap terisi, pesan menjelaskan langkah pemulihan, dan customer dapat meminta kode lagi atau mengganti email.
4. Pengunjung ingin melihat Temenin sebelum masuk. Berhasil jika halaman publik dan empty state dapat dilihat tanpa sesi.

Setelah rilis, pantau penyelesaian tugas, waktu pengerjaan, error permintaan/verifikasi OTP, dan laporan bantuan. Baseline belum dikumpulkan.

## Gerbang pengiriman

- **Pemeriksaan kode:** `npm test` lulus (17 tes); `node --check` lulus untuk helper request dan tesnya; kompilasi Astro lulus untuk shell bersama, `/`, dan `/login`; pemindaian whitespace tidak menemukan spasi di akhir baris.
- **Build dan server:** sengaja tidak dijalankan. Pemilik akan menjalankan `npm run dev` secara manual.
- **Pemeriksaan visual:** BELUM DIVERIFIKASI. Screenshot browser dan alur runtime tidak dijalankan karena pemilik ingin menyalakan server sendiri. CLI RYUX dan paket scannernya tidak tersedia; perintah `npx --no-install @ryuxdsgn/design-intelligence scan src/layouts/CustomerShell.astro src/pages/index.astro src/pages/login.astro` belum dijalankan.
- **Reproduksi OTP terbaru:** handler request dipanggil dengan `.env` saat ini; hasilnya 503 `auth_unavailable` dengan log `config_postgrest_url`. Pemanggilan berhenti sebelum akses jaringan, PostgREST, atau SMTP.
- **Reproduksi origin lokal:** POST langsung ke server dev dengan `Origin: http://localhost:4321` dan body kosong kini memberi 400 `invalid_input`, bukan 403. Body kosong membuat tes berhenti sebelum akses PostgREST atau SMTP.
- **Konfigurasi lokal terbaru (nilai rahasia tidak ditampilkan):** `SMTP_URL`, `EMAIL_FROM`, `OTP_PEPPER`, dan `POSTGREST_JWT_SECRET` ada; kedua secret memenuhi syarat panjang minimum. `POSTGREST_URL` belum diisi; `POSTGREST_DB_URI` adalah URL koneksi database, bukan URL API PostgREST.
- **Ketergantungan runtime:** endpoint PostgREST yang ada harus dapat dijangkau oleh Astro. Koneksi SMTP dan autentikasi provider belum diuji. Email yang belum terdaftar tidak menerima OTP pada mode Masuk; pilih Daftar untuk membuat akun.
- **Template email OTP:** masa berlaku memakai TTL yang sama dengan challenge; template mengirim HTML dan teks biasa. SMTP nyata dan render di klien email belum diuji; build tidak dijalankan agar pemilik menjalankan `npm run dev` manual.
- **Perlindungan spam OTP:** migrasi `0003_otp_resend_backoff.sql` belum diterapkan. Sebelum migrasi dijalankan, database masih memakai jeda 60 detik tetap. Batas ini per role/email, bukan per IP; throttling lintas banyak alamat perlu konfigurasi IP tepercaya dari reverse proxy.

### RYUX Delivery Gate — perubahan OTP

PRODUCT        PASS · jeda 1/3/5 menit berasal dari permintaan pengguna; batas 5 per jam mempertahankan default yang ada · evidence Thin: brief pengguna dan implementasi lama · modules read: frontend, content, edge-cases, design-system, unslop · required not read: none
UX             NOT VERIFIED · copy sukses ditinjau, tetapi alur belum diuji oleh customer
CONTENT        PASS · pesan konfirmasi netral dan template memakai copy Bahasa Indonesia · evidence Thin: copy dan warna biru diamati di source Temenin
UI             NOT VERIFIED · template HTML belum dirender di klien email
DESIGN SYSTEM  PASS · memakai palet biru yang sudah ada; tidak menambah logo atau komponen
ACCESSIBILITY  NOT VERIFIED · struktur semantik dan versi teks ada, tampilan klien email belum diperiksa
RESPONSIVE     NOT VERIFIED · layout tabel fleksibel, belum dirender pada ukuran layar email
EDGE CASES     NOT VERIFIED · batas per role/email dan percobaan paralel ditangani di SQL; migrasi belum dijalankan terhadap Postgres
CODE QUALITY   NOT VERIFIED · `npm test` lulus (17 tes); migrasi dan build belum dijalankan
VISUAL QA      NOT VERIFIED · tidak ada render email; RYUX CLI tidak tersedia
UNSLOP         PASS · tidak ada metrik, logo, atau klaim layanan yang dibuat-buat
FINAL          NOT VERIFIED

## Laporan RYUX — Poles admin pesanan

**Read:** halaman ini adalah task UI admin untuk memindai jadwal dan memperbarui status pesanan. Kolom, data PostgREST, dan pilihan status tetap dipertahankan.

| # | Where | Now | Change | Why | Bobot |
|---|---|---|---|---|---|
| 1 | `/admin/pesanan`, saat daftar gagal dimuat | Tabel tetap menampilkan “Memuat pesanan…” dan hanya ada pesan global | Tampilkan keadaan gagal di tabel dengan tombol “Coba lagi” | Pengguna dapat memulihkan daftar tanpa memuat ulang halaman (RX-EC-01/02) | Medium · Confirmed |
| 2 | `/admin/pesanan`, lebar sempit | Tabel selebar 930 px dapat digulir, tetapi kolom ID ikut bergeser | Pertahankan kolom pesanan di sisi kiri selama tabel digulir | Identitas baris tetap terlihat saat membandingkan kolom lain (RX-RD-04) | Medium · Confirmed |
| 3 | `/admin/pesanan`, heading dan baris data | Label “OPERASIONAL” serta keterangan status berulang; mitra dan jadwal tampil sebagai satu baris | Hilangkan pengulangan, susun mitra/kategori serta tanggal/jadwal dalam dua tingkat | Daftar lebih mudah dipindai tanpa menambah metrik atau aturan pesanan (RX-UI-01) | Low · Confirmed |
| 4 | `/admin/pesanan`, kolom Total | Nominal memakai format currency dengan spasi setelah Rp dan rata kiri | Tampilkan `Rp1.250.000` dan ratakan nominal ke kanan | Format Rupiah konsisten dan digit lebih mudah dibandingkan (RX-CD-02) | Low · Confirmed |

### Keputusan dan yang dipertahankan

- Tetap memakai endpoint admin yang ada, komponen tabel dan tombol proyek, serta pilihan status yang dikirim server.
- Tidak menambah filter, metrik, alur pembayaran, atau data contoh.
- Jumlah pesanan diumumkan sebagai status; kegagalan memuat tetap menyampaikan detail melalui notice bersama.

### Gerbang pengiriman

- **Kode:** `npm test` lulus (27 tes); skrip inline lolos `node --check` dan self-check format Rupiah. Astro transform tidak dijalankan karena `@astrojs/compiler` tidak dapat di-resolve; build tidak dijalankan.
- **Visual/responsif:** belum diverifikasi melalui render. Server `localhost:4321` tidak aktif saat diperiksa; `dev` dan build tidak dijalankan mengikuti arahan pemilik.
- **Aksesibilitas:** status dan jumlah memakai live region; tombol retry memakai komponen proyek dan target 44 px. Keyboard/focus belum diuji di browser.
- **RYUX scan:** CLI tidak terpasang lokal dan pemindaian belum dijalankan.
- **Yang belum dapat diverifikasi:** keadaan nyata saat data berhasil dimuat, retry, perubahan status, dan perilaku sticky pada browser.

## Pengaturan fee aplikasi

| # | Sebelum | Sesudah |
|---|---|---|
| 1 ✓ | Admin mengisi fee aplikasi dan fee mitra. | Admin memilih satu jenis dan mengisi satu nilai fee aplikasi. |
| 2 ✓ | Bagian mitra perlu diatur tersendiri. | Pratinjau menghitung bagian mitra dari sisa nilai pesanan contoh. |

Untuk uji dashboard, simpan 20%, muat ulang, lalu ubah menjadi Rp20.000. Contoh pesanan Rp100.000 harus menampilkan bagian mitra Rp80.000 pada kedua mode. Masukkan nominal yang melebihi nilai pesanan contoh dan periksa pesan pratinjau.

### Detail

- Product dan UX — aturan pembagian mengikuti permintaan pengguna. Nilai Rp100.000 diberi label sebagai contoh.
- Content dan UI — satu form, satu tombol simpan, satu pratinjau pembagian. Form memakai kontrol dashboard yang sudah ada.
- Edge cases — memuat, gagal memuat dengan tombol coba lagi, menyimpan, berhasil, gagal menyimpan, nilai kosong atau tidak valid, serta potongan melebihi contoh.
- Code quality — 28 tes lulus dan build Astro berhasil. Skrip pratinjau diperiksa dengan DOM tiruan untuk 20%, Rp20.000, nominal melebihi contoh, dan input tidak valid.
- Visual QA, aksesibilitas, dan responsivitas — belum diverifikasi di browser. CLI RYUX tidak tersedia.
- Integrasi — migrasi 0010 belum diterapkan ke database. Pratinjau berada di dashboard, sementara checkout belum terhubung.
- Final — verifikasi kode selesai. Verifikasi visual dan database masih terbuka.

## Laporan RYUX — Kontrol status pesanan

| # | Sebelum | Sesudah | Dampak |
|---|---|---|---|
| 1 ✓ | Pilihan status memakai style select umum dengan tinggi minimum 38 px. | Select native tampil seperti kontrol aksi ber-outline, memiliki chevron, target 44 px, dan state hover/disabled yang jelas. | Kontrol status lebih mudah dikenali dan disentuh; perilaku keyboard serta endpoint update tetap memakai select dan alur yang ada. |

### Detail

- **Keputusan:** pertahankan elemen `<select>` native karena sudah menangani pilihan dan keyboard tanpa komponen/dependensi baru; tampilkan dengan token tema admin dan tanpa warna status tambahan.
- **Sumber:** pola kontrol dan token dibaca dari `src/styles/admin.css`, `src/styles/global.css`, `src/pages/admin/pesanan.astro`, dan komponen UI yang tersedia. Bukti tipis: pemeriksaan source; halaman tidak berhasil dirender.
- **Pemeriksaan:** `npm test` lulus (28/28); CSS lulus parse dengan Lightning CSS. `npm run dev` dan build tidak dijalankan sesuai arahan pemilik. Server lokal di `localhost:4321` tidak aktif; CLI RYUX tidak tersedia.
- **Yang belum diverifikasi:** render visual, ukuran responsif, keyboard/focus di browser, dan update status terhadap endpoint nyata.

### RYUX Delivery Gate — kontrol status

PRODUCT        PASS · tidak mengubah aturan atau pilihan status · evidence Thin: source pesanan · rationale 1 baris, annotations none · modules read: ui, design-system, accessibility, frontend, unslop · required not read: none
UX             PASS · pilihan tetap bersebelahan dengan pesanan dan memakai alur update yang ada · evidence Thin
CONTENT        N/A · label dan copy tidak berubah
UI             NOT VERIFIED · point of view: admin Temenin yang sudah ada · directions shown 0 · skipped: perubahan kecil pada kontrol yang sudah ada (RX-UI-26) · native select, tanpa ikon/aset baru
DESIGN SYSTEM  PASS · token tema digunakan; library instances 0, new local 0, redrawn 0
ACCESSIBILITY  NOT VERIFIED · native select dan focus rule diperiksa di source; keyboard/focus serta kontras belum diperiksa pada render
RESPONSIVE     NOT VERIFIED · tabel memakai scroll horizontal yang sudah ada; ukuran 320, 390, dan 1280 px belum dirender
EDGE CASES     NOT VERIFIED · alur simpan/gagal tidak berubah; state disabled belum diperiksa di browser
CODE QUALITY   NOT VERIFIED · `npm test` lulus (28/28) dan CSS lolos parse; build tidak dijalankan sesuai arahan pemilik
VISUAL QA      NOT VERIFIED · tidak ada render; server lokal mati dan CLI RYUX tidak tersedia
UNSLOP         PASS · tidak menambah data, warna status rekaan, atau dekorasi tanpa fungsi
FINAL          NOT VERIFIED

## Laporan RYUX — status dan pesanan produksi

| # | Perubahan | Hasil |
|---|---|---|
| 1 ✓ | Status admin kini diubah lewat dialog, terpisah dari badge status; tersedia pencarian dan filter status. | Status `selesai`, `ditolak_admin`, dan `dibatalkan_customer` tidak menawarkan aksi perubahan. Server dan trigger database juga menolak perubahan status terminal. |
| 2 ✓ | Pembatalan customer memakai endpoint milik customer dan hanya mengubah pesanan milik sesi tersebut. | Customer dapat membatalkan semua status sebelum tiga status final; akses data dibatasi lagi oleh RLS Postgres. |
| 3 ✓ | Pesanan memakai `temenin_api.orders` dengan FK langsung ke tabel mitra yang sudah ada, `temenin_demo.partners`. | Tidak ada tabel atau flag terpisah untuk membedakan mitra demo dan produksi. |
| 4 ✓ | `/admin/mitra` tetap menjadi satu-satunya halaman pengelolaan mitra dan membuat record pada tabel yang sama. | Endpoint provisioning profil terpisah dihapus; profil akun mitra tetap memakai pemetaan akun yang sudah ada. |
| 5 ✓ | Beranda customer berhenti memakai kategori dan mitra demo. | Mitra hanya tampil dari profil produksi aktif; katalog layanan dan pesanan kosong memiliki empty state. |

### Keputusan dan batas lingkup

- Model pesanan berisi customer, `partner_id` dari tabel mitra yang sama, permintaan layanan, jadwal, lokasi, catatan, status, dan timestamp. Form pembuatan pesanan ditunda sesuai pilihan pemilik; harga dan alur pembayaran tidak disimpulkan dari prototipe.
- Katalog publik, halaman admin, pesanan, dan pemetaan akun memakai tabel mitra yang sama tanpa penanda demo/produksi.
- Migrasi `0013_production_orders.sql` membuat tabel pesanan yang langsung mereferensikan `temenin_demo.partners`. Migrasi `0014_shared_partners.sql` mengubah instalasi lama dari FK `partner_profile_id` ke `partner_id` dan hanya menghapus tabel `partner_profiles` jika kosong; migrasi berhenti bila ada pesanan/profil lama yang perlu dipetakan.
- Pemeriksaan schema read-only menemukan 0013 tercatat sudah diterapkan dengan bentuk lama. Tabel profil lama dan tabel pesanan sama-sama kosong, tetapi checksum 0013 berbeda dari file repository. Runner hanya menerima checksum historis yang terverifikasi ini agar 0014 dapat berjalan tanpa mengubah ledger lama.
- Migrasi belum dijalankan. Perlu backup database sebelum `npm run db:migrate`; tidak ada database/container baru dibuat.
- Migrasi belum diterapkan. Perlu backup database sesuai prosedur operasional sebelum menjalankan `npm run db:migrate`; tidak ada database/container baru dibuat.

### Gerbang pengiriman

- **Pemeriksaan:** tes regresi mereproduksi respons 503 sebelum perbaikan; `npm test` lulus (37/37) dan `node --check` lulus. Pemeriksaan PostgREST read-only membuktikan permintaan kolom `is_production` menghasilkan `400 / 42703`, sementara view pesanan merespons `200`.
- **Database:** schema, jumlah baris terkait, dan migration ledger diperiksa read-only; tidak ada kredensial atau isi record yang dicetak. Migrasi belum dijalankan dan SQL belum diterapkan pada server.
- **Dev/build:** tidak dijalankan agar pemilik dapat menjalankan `npm run dev` sendiri.
- **Visual dan aksesibilitas:** belum diverifikasi melalui browser. Komponen Dialog shadcn-vue ditambahkan; impor, tombol penutup, label kontrol, target sentuh, dan audit checklist source diperiksa. Keyboard, fokus, mobile, dan render dialog masih perlu diperiksa setelah server dinyalakan.
- **Masih menunggu keputusan/data:** backup sebelum migrasi, katalog layanan dan harga, serta alur pembuatan pesanan. Lokasi customer/mitra tetap belum terhubung.

### RYUX Delivery Gate — pesanan produksi

PRODUCT        PASS · model baru tidak memakai tarif atau aturan pembayaran demo · evidence: keputusan pemilik dan schema aktual
UX             PASS · pencarian/filter dan aksi status dipisahkan; pembatalan meminta konfirmasi
CONTENT        PASS · label status menyebut pihak yang menolak atau membatalkan
UI             NOT VERIFIED · dialog tidak dirender karena server lokal tidak dinyalakan
DESIGN SYSTEM  PASS · memakai Button, Table, Skeleton, dan Dialog shadcn-vue yang ada/ditambahkan
ACCESSIBILITY  NOT VERIFIED · markup semantik diperiksa, keyboard/focus belum dijalankan di browser
RESPONSIVE     NOT VERIFIED · CSS filter/mobile diperiksa dari source, belum dirender
EDGE CASES     PASS · role salah, origin salah, UUID invalid, status final, pencarian kosong, dan filter diuji/dibatasi
CODE QUALITY   PASS · 36 tes, pemeriksaan sintaks JavaScript, dan parse CSS lulus; migrasi database belum diterapkan
VISUAL QA      NOT VERIFIED · sesuai arahan, tidak menjalankan dev atau build
UNSLOP         PASS · tidak mengisi katalog, harga, atau record contoh
FINAL          NOT VERIFIED · menunggu backup dan penerapan migrasi, lalu pemeriksaan browser

## Jurnal dan laporan pesanan

| # | Sebelum | Sesudah |
|---|---|---|
| 1 ✓ | Status pesanan dan fee belum menghasilkan jurnal. | Admin mencatat pembayaran, refund, pencairan, serta koreksi berdasarkan referensi bukti. |
| 2 ✓ | Mitra belum memiliki laporan pribadi. | Mitra menggunakan login email OTP yang ditautkan oleh admin untuk melihat transaksi sendiri. |

### Detail

- Product dan UX — pencatatan manual, laporan admin dan mitra, serta lingkup pesanan sesuai keputusan pengguna.
- Content dan UI — satu form transaksi dengan isian sesuai jenis transaksi. Laporan admin menampilkan jurnal debit-kredit. Laporan mitra menampilkan nominal, fee, bagian mitra, dan saldo.
- Edge cases — referensi ganda, percobaan ulang, nominal berlebih, koreksi, akun belum tertaut, dan laporan kosong memiliki jalur penanganan.
- Code quality — build Astro dan integrasi PostgreSQL terisolasi dijalankan.
- Visual QA dan aksesibilitas — belum diverifikasi di browser. CLI RYUX tidak tersedia.
- Final — migrasi database proyek dan pemeriksaan browser masih terbuka.

## Laporan RYUX — Sistem visual responsif Temenin (2026-12-10)

### Lingkup dan keputusan

Penyegaran mencakup beranda customer, login customer dan admin, shell customer/admin, halaman mitra, serta halaman admin yang memakai shell bersama. Alur OTP, sesi, API, validasi, dan data tetap menggunakan implementasi yang ada.

| Area | Sebelum | Sesudah | Dampak |
|---|---|---|---|
| Shell customer | Bingkai sempit berorientasi ponsel | Konten responsif; navigasi bawah untuk layar kecil dan header untuk layar lebar | Ruang layar mengikuti perangkat tanpa mengubah rute. |
| Warna dan tema | Beberapa warna halaman ditulis langsung | Token semantik untuk latar, teks, aksi, status, border, dan focus ring dalam tema terang/gelap | Palet dipakai lintas halaman dan tema tersimpan setelah dipilih. |
| Aksi dan tombol | Sebagian aksi customer memakai style lokal | Tombol memakai komponen Button shadcn-vue yang sudah terpasang | Variasi primer, outline, ghost, dan destructive lebih konsisten; ID dan handler yang ada tetap dipakai. |
| Status order | Kartu order memakai warna tetap | Kartu, status, dan pesan memakai token semantik | Informasi order tetap terbaca pada tema gelap. |
| Tipografi | Ukuran metadata kecil dan tidak terpusat | Skala tipografi semantik dipetakan ke Tailwind; teks metadata minimum 12 px | Ukuran umum mudah diselaraskan tanpa menambah dependensi. |

Tidak ada komponen UI baru, data contoh, endpoint, aturan bisnis, atau dependensi yang ditambahkan. `DESIGN.md` mencatat arah visual, bukti, asumsi, dan keterbatasan QA.

### Pemeriksaan

- `npm test` — 31 dari 33 tes lulus. Dua kegagalan ada di file yang tidak diubah: `test/demo-seed.test.js:77` memiliki syntax error pada regex, dan `test/order-status.test.js:40` mengharapkan tabel demo lama yang tidak ada di migrasi saat ini.
- `npm run build` — lulus; Astro menghasilkan server build.
- Pemeriksaan kode — selector warna lama dan nilai warna langsung pada file yang disentuh tidak ditemukan.
- Browser, keyboard, dan viewport — belum diperiksa karena runtime browser/Playwright tidak tersedia.
- Pemindaian RYUX — tidak dijalankan; CLI proyek tidak tersedia. Skill melarang menggantinya dengan pemindai lain. Untuk menambah audit, jalankan `ryux install --save-dev` di lingkungan yang mengizinkan instalasi.

### RYUX Delivery Gate

PRODUCT        PASS · peran dan alur bersumber dari README serta halaman yang ada; tidak mengklaim riset pengguna · evidence Thin · rationale 5, annotations none · modules read: analyze, design, build, design-md, design-deliver, qa, product, ux, forms, interaction, edge-cases, content, ui, design-system, accessibility, responsive, frontend, unslop · required not read: none
UX             PASS · navigasi dan alur kerja yang ada dipertahankan · pricing: no pricing
CONTENT        PASS · tidak menambah harga, aturan, atau angka produk · open rules on screen 0/0 newly introduced
UI             NOT VERIFIED · task UI; signature: aksen biru Temenin pada permukaan netral · direction dari brief pengguna; alternatives shown 0 · tidak ada aset baru · ilustrasi baru: none
DESIGN SYSTEM  NOT VERIFIED · token warna, tipe, radius, Tailwind, dan Button dipakai; audit visual ukuran ikon, varian, dan kontras belum dirender · new local 0, redrawn 0
ACCESSIBILITY  NOT VERIFIED · label, landmark, focus style, target, aria state, dan reduced-motion diperiksa di source; keyboard dan kontras belum diuji di browser
RESPONSIVE     NOT VERIFIED · breakpoint dan layout mobile diperiksa di source; 320, 390, dan 1280 px belum dirender
EDGE CASES     NOT VERIFIED · state kosong, gagal, dan tidak tersedia tetap ada di source; API/email dan jalur browser tidak dijalankan
CODE QUALITY   NOT VERIFIED · `npm run build` lulus; `npm test` 31/33 dengan 2 kegagalan pada test database yang tidak diubah; tidak ada perintah lint terkonfigurasi
VISUAL QA      NOT VERIFIED · browser/Playwright dan CLI RYUX tidak tersedia; tidak ada render yang diperiksa
UNSLOP         PASS · tidak ada mock data, angka pemasaran, aset, atau dependensi baru
FINAL          NOT VERIFIED · build dan tes lulus; render visual, viewport, keyboard, serta kontras masih perlu diperiksa di browser

## Addendum — Tipografi beranda (2026-12-11)

### Read

Ini **polish** tipografi pada beranda pengunjung/customer. Saya meninjau hero, kategori, mitra, empty state, CTA, footer, serta token dan komponen shell yang tampak di beranda. Konten, sumber data, gambar, filter, tautan, navigasi, dan aksi tetap dipertahankan. Working tree sebelumnya sudah memuat perubahan H1 dari 27 px menjadi 20 px; setelah audit seluruh halaman, skala itu membuat H1 terlalu dekat dengan heading bagian. H1 akhir tetap di bawah ukuran awal pada mobile dan mendapat rentang fluid yang dibatasi pada desktop.

| # | Temuan | Sebelum | Sesudah | Dampak | Bobot |
|---|---|---|---|---|---|
| 1 ✓ | Hero H1 | 27 px awal; perubahan yang sudah ada di working tree 20 px tetap untuk semua lebar | `clamp(22–24 px)`, weight 700, line-height 1.15 | Lebih kecil dari H1 awal, tetap jelas di atas H2 18 px, dan tidak mengunci satu ukuran untuk semua viewport. | Medium · Confirmed |
| 2 ✓ | Heading bagian, isi, dan metadata | H2 16 px; H3/body 14 px; caption 12 px | H2 18 px; H3/body 15 px; caption 13 px | Membuat urutan heading lebih terbaca dan menaikkan teks isi/metadata tanpa mengecilkan seluruh halaman. | Medium · Confirmed |
| 3 ✓ | Penekanan dan jarak | Heading 800; beberapa jarak 5/7/9/10/13 px | Heading 700/600; jarak utama mengikuti langkah 4/8/12/16 px | Mengurangi kesan tebal dan membuat jarak antarkelompok lebih konsisten. | Low · Confirmed |

**Keputusan:** mempertahankan Plus Jakarta Sans dan variabel semantik yang sudah ada, lalu menyetel nilai empat token hanya di `.home`. H1 22–24 px, H2 18 px, H3/body 15 px, dan caption 13 px memberi tiga tingkat isi plus metadata; biaya pilihannya, nilai token homepage berbeda dari halaman lain. `DESIGN.md`: `Inter with system fallback; semantic type scale in src/styles/global.css` → `Plus Jakarta Sans with system fallback; semantic type scale in src/styles/global.css, with homepage H1 22–24 px, H2 18 px, H3/body 15 px, and caption 13 px in src/pages/index.astro`.

### Kept

CTA dan target 44 px, isi, warna, underline hero, foto, kartu, susunan bagian, navigasi, serta semua interaksi tidak berubah. Teks heading boleh membungkus pada lebar sempit; tidak ada perubahan logic atau state.

### Checks

- `npm test` — 69/69 lulus.
- `npm run build` — lulus.
- `git diff --check` — lulus.
- Audit seluruh aturan tipografi halaman dilakukan dari source; visual viewport dan kontras tidak dapat diperiksa karena Playwright/browser runtime tidak tersedia. RYUX CLI juga tidak tersedia pada skill atau proyek, sehingga `ryux scan` tidak dijalankan.

### RYUX Delivery Gate — tipografi beranda

PRODUCT        PASS · tujuan dan aksi beranda mengikuti `DESIGN.md` dan route yang ada; tidak ada aturan atau data produk baru · evidence Thin · rationale 1 baris, annotations none · modules read: product, ux, ui, design-system, frontend, qa, accessibility, responsive, unslop · required not read: none
UX             PASS · tujuan beranda dan CTA tetap; navigasi serta alur mitra tidak berubah · pricing: no plans
CONTENT        PASS · copy tidak berubah; harga/rating tetap bersumber dari data · open rules on screen 0/0
UI             NOT VERIFIED · skala dan spacing ditinjau dari source, belum dari render · point of view: Temenin customer yang sudah ada, signature: aksen biru · directions shown 0 · skipped: polish dalam arah DESIGN.md · draw seed none, surface kept · made assets 0, content art none
DESIGN SYSTEM  NOT VERIFIED · empat nilai token semantik dibatasi ke homepage; hitung visual pada render belum tersedia · icon strokes n/a, icon colours n/a, uneven sets 0, missing variants 0, smallest-width examples 0 · library instances 0, new local components 0, redrawn 0 · not drawn
ACCESSIBILITY  NOT VERIFIED · body 15 px dan caption 13 px dari source; kontras, zoom, dan focus belum diperiksa di browser
RESPONSIVE     NOT VERIFIED · H1 memakai `clamp()` dan judul dapat wrap; 320, 390, dan 1280 px belum dirender
EDGE CASES     N/A · tidak ada state atau interaksi yang berubah · home × partner/category data: populated, empty, load error — tampilan state tetap
CODE QUALITY   PASS · `npm test` 69/69, `npm run build`, dan `git diff --check` lulus
VISUAL QA      NOT VERIFIED · tidak ada render atau sheet; Playwright/browser dan RYUX CLI tidak tersedia
UNSLOP         PASS · tidak ada copy, metrik, data, komponen, aset, atau dekorasi baru
FINAL          NOT VERIFIED
