# Temenin

Temenin is a server-rendered Astro application. Customer authentication uses email OTP; admin authentication uses a password and a separate server-side session. The homepage reads categories and selected active, verified talent profiles through read-only views in `temenin_api`. Admin endpoints manage catalog profiles, production order statuses, fee settings, and accounting. Customers can read and cancel their own production orders.

## Database

The application uses one logical PostgreSQL database with three separate schemas: `temenin_api` for PostgREST, `temenin_private` for private application data, and `temenin_meta` for the migration ledger. `compose.yaml` runs the app and PostgREST only; PostgreSQL is external and must not be started or recreated from this repository.

`db/migrations/0001_consolidated_baseline.sql` is the canonical schema for a clean database. It contains one final definition per object, no prototype schema or account/catalog data, and a single default fee-settings row. The migration runner creates the `temenin_meta.schema_migrations` ledger and records the baseline checksum. Future schema changes should be additive migrations after this baseline. Historical migration files remain in Git history but are no longer in the active migration directory.

The migration runner applies checksummed files once and rejects unknown or edited history. The configured migration connection must be able to create the application roles and schemas and set `temenin_owner` for application objects. `MIGRATION_DATABASE_URL`, `POSTGREST_DB_URI`, and `POSTGREST_DOCKER_DB_URI` must point to the same logical database; their hosts and ports may differ for host and Docker networking. The runner falls back to `POSTGREST_DB_URI` when `MIGRATION_DATABASE_URL` is empty, but deployment configuration should set all three explicitly.

Catalog records belong in `temenin_private.categories` and `temenin_private.talents`; PostgREST exposes only approved fields through views in `temenin_api`. `npm run db:seed` remains a no-op until approved production seed data is configured; it never inserts prototype records.

Admin accounts are provisioned by an operator; there is no admin registration route or default password. After applying the baseline, create the account and set its password in an interactive terminal:

```sh
npm run db:migrate
npm run db:seed-admin -- admin@example.com "Admin Name"
npm run admin:set-password -- admin@example.com
```

The admin seeder inserts an active account with no password and leaves an existing account unchanged. The password prompt is hidden; setting a password requires an active admin row and a migration-capable database connection.

## Configure and run

Copy `.env.example` to the untracked `.env` and fill it with values supplied for the target environment. Required values are:

- `APP_ORIGIN`: the exact public origin, without a path.
- `POSTGREST_URL`: the PostgREST HTTP base URL reachable by Astro. Docker Compose sets the internal service URL for the container; when running `npm run dev` on the host, set the host-reachable URL here.
- `POSTGRES_NETWORK`: the existing Docker network that can reach the approved PostgreSQL service.
- `POSTGREST_DB_URI`: database connection for host runs (`npm run postgrest`, migration scripts) and approved database.
- `POSTGREST_DOCKER_DB_URI`: the same database connection using the address reachable from the Compose PostgREST container. If PostgreSQL runs directly on the Linux host, use `host.docker.internal:<host-port>` (Compose maps this name to the host gateway); if PostgreSQL is another container on the shared Docker network, use that container's service name and port, such as `postgres18:5432`.
- `MIGRATION_DATABASE_URL`: migration/operator connection to the same logical database. It may use a separate role with migration privileges; set it explicitly for deployments. The runner falls back to `POSTGREST_DB_URI` if it is empty.
- `POSTGREST_JWT_SECRET` and `OTP_PEPPER`: separate randomly generated secrets of at least 32 bytes.
- `SMTP_URL` and `EMAIL_FROM`: details from the selected email provider.

Customer OTP request throttling is enforced atomically by Postgres per role and email: the first request for an eligible address is processed immediately, then retries wait 1 minute, 3 minutes, and 5 minutes. Later retries keep the 5-minute wait. The hourly cap defaults to 5 and can only be lowered. This does not rate-limit requests spread across many different email addresses; a trusted client-IP limit needs the VPS proxy's forwarding configuration.

The sample leaves service addresses, provider settings, and secrets blank. Generate `.env` locally or on the VPS and keep it out of Git. For HTTPS, terminate TLS using the VPS's approved reverse proxy and set `APP_ORIGIN` to that origin. In Compose, the app listens on port 4321 inside the container and publishes to `APP_BIND_ADDRESS:4322` on the host; point the reverse proxy at that host port. The checked-in compose file uses the existing external Docker network and contains no PostgreSQL service or volume. Partner image uploads are stored separately in the `temenin_uploads` Docker volume; host development stores them under the ignored `uploads/` directory. Uploaded JPG and WebP files are limited to 5 MB and retain `/images/...` URLs accepted by the current database constraint. Keep the Docker volume when recreating the app container so uploaded images remain available.

The Nginx site for `temenin.pemdeslobar.com` is in `deploy/nginx/temenin.pemdeslobar.com.conf`; copy it into `sites-available`, enable it, then run `nginx -t` and reload Nginx. It proxies to `127.0.0.1:4322`, supports order WebSockets and Certbot's HTTP challenge, and sets frame protection and other security headers. Astro automatically emits a strict CSP response header with the built scripts' hashes, so new builds need no manual hash changes. Apply the Nginx frame-ancestor header in both HTTP and HTTPS server blocks, and remove any old static `script-src` hash list from the HTTPS block. Use Certbot to add TLS after DNS points to the VPS. Afterward, add `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;` inside Certbot's HTTPS server block. Only enable `includeSubDomains` if every nested subdomain will use HTTPS. A+ cannot be verified until the live domain is scanned after Certbot configures TLS.

After an operator approves the database migration, PostgREST connection, email provider, admin provisioning, origin, and network, start the app and PostgREST API with:

```sh
docker compose up --build -d
```

This repository has not been deployed to a VPS. The current VPS domain, TLS proxy, database target, and email provider are not known.

### Run without Docker

PostgREST must run somewhere the Astro process can reach. With PostgreSQL reachable from the host and the migration applied:

```sh
npm run postgrest   # PostgREST on http://127.0.0.1:4323 using POSTGREST_DB_URI and POSTGREST_JWT_SECRET from .env
npm run dev         # Astro on http://localhost:4321
```

`npm run postgrest` requires the `postgrest` binary (`brew install postgrest`), binds to `127.0.0.1` and port `4323` by default, and accepts `POSTGREST_HOST`/`POSTGREST_PORT` overrides. It uses `POSTGREST_DB_URI`, which is the host-reachable database address. Set `POSTGREST_URL=http://127.0.0.1:4323` in `.env` for host runs; the Compose file overrides that value for the app container.

`npm run dev` and `npm run preview` load `.env` into the server process. The Compose PostgREST container connects from inside Docker, so it uses `POSTGREST_DOCKER_DB_URI` instead of the host's loopback address. For PostgreSQL running directly on Linux, use the host gateway and the port PostgreSQL listens on; configure PostgreSQL to accept connections from the Docker network only, not from the public internet. Keep both URIs pointing at the same database.

The Compose PostgREST service publishes port `4323` on `127.0.0.1` only, so an Astro process running on the host can use either `npm run postgrest` or `docker compose up -d postgrest` with the same `POSTGREST_URL`. Run only one of them at a time.

Audit documents under `report/` are dated snapshots and may mention migration files that now exist only in Git history. Use this section and `db/migrations/0001_consolidated_baseline.sql` for the current database plan.



## Checks

```sh
npm test
npm run build
npm run db:migrate
```

Email delivery and database-backed OTP/session behavior require the configured email service and approved migration; they have not been verified against the configured services.

## Jurnal transaksi pesanan

Saat pesanan berubah menjadi selesai, sistem mencatat pendapatan talent otomatis dari tarif per jam yang disimpan saat pesanan dibuat dikali durasi, lalu memotong fee aplikasi yang berlaku saat pesanan selesai. Referensi jurnal memakai ID pesanan sehingga penyelesaian ulang tidak membuat catatan kedua. Order yang dibuat sebelum snapshot tarif tersedia tetap perlu diverifikasi dan dicatat admin secara manual.

- Pendapatan otomatis mencatat piutang pesanan, pendapatan fee, dan saldo mitra. Jurnal ini tidak menambah Kas/Bank sebelum pembayaran benar-benar diterima.
- Pembayaran yang diverifikasi admin untuk order dengan pendapatan otomatis mencatat pelunasan piutang tanpa menambah saldo talent atau fee untuk kedua kalinya. Pembayaran untuk transaksi manual lama tetap mencatat debit Kas/Bank, kredit pendapatan fee, dan kredit saldo mitra.
- Refund mengurangi Kas/Bank jika pembayaran sudah diterima; jika belum, refund mengurangi piutang pesanan. Fee dan bagian mitra dibalik proporsional berdasarkan transaksi sumber. Refund setelah pencairan dapat membuat saldo mitra untuk pesanan negatif.
- Pencairan mengurangi saldo mitra dan Kas/Bank. Satu transfer boleh dicatat bertahap per pesanan dengan referensi unik per alokasi, misalnya nomor transfer ditambah nomor pesanan.
- Untuk koreksi, buat **Jurnal pembalik** dengan referensi koreksi dan nomor jurnal asli. Balik transaksi aktif terbaru pada pesanan terlebih dahulu. Jurnal asli tetap tersimpan.
- Dari **Admin → Mitra → Detail → Akses laporan**, admin menautkan profil mitra ke akun email OTP yang identitasnya sudah diverifikasi. Mitra masuk melalui **Laporan Mitra** di `/mitra/laporan` dan hanya bisa melihat transaksi profil yang tertaut.

Laporan ini merangkum transaksi pesanan yang telah diposting. Untuk memastikan kelengkapan, cocokkan referensi dan nominal di jurnal dengan mutasi bank serta bukti refund dan transfer. Simpan bukti asli di sumbernya. Temenin menyimpan referensi bukti dan jejak pencatatan.

Tes integrasi jurnal ada di `test/order-accounting.sql`. Jalankan dengan `psql -v ON_ERROR_STOP=1 -f test/order-accounting.sql` setelah seluruh migrasi berhasil di database uji terisolasi.
