# Temenin

Temenin is a server-rendered Astro application. Customer authentication uses email OTP; admin authentication uses a password and a separate server-side session. The homepage reads categories and selected active, verified partner profiles through read-only views in `temenin_api`. Admin endpoints manage catalog profiles, production order statuses, fee settings, and accounting. Customers can read and cancel their own production orders; prototype records remain isolated from those workflows.

## Current integration state

The inspected PostgreSQL instance belongs to another application. Its Docker network is `postgres18_network`; no Temenin schema or PostgREST service was present during inspection. `compose.yaml` defines the app and a PostgREST API container on that external network. It does not define PostgreSQL or a database volume. Do not start the stack until the target database, service DNS name, and role credentials are approved.

Migrations 0001_temenin_auth.sql and 0002_demo_content.sql are the consolidated schema for a clean development database. The first defines authentication and fee settings; the second defines the isolated prototype snapshot, catalog views, production orders, and accounting. The runner recognizes a complete, checksummed pre-consolidation history without changing that database, and stops on partial legacy history. Database state depends on the target; inspect `temenin_meta.schema_migrations` and review the target schema before applying migrations. Back up the database before an operator applies schema changes.

Admin accounts are provisioned by an operator; there is no admin registration route or default password. After applying migrations, create the account and set its password in an interactive terminal:

```sh
npm run db:migrate
npm run db:seed-admin -- admin@example.com "Admin Name"
npm run admin:set-password -- admin@example.com
```

The admin seeder inserts an active account with no password and leaves an existing account unchanged. The password prompt is hidden; setting a password requires an active admin row and a migration-capable database connection.

## Prototype content migration and seed

`db/migrations/0002_demo_content.sql` creates an isolated `temenin_demo` schema with URL columns, public catalog views, and admin content views. `temenin_demo.orders` is a frozen snapshot from the retired UI; `temenin_api.orders` is the separate production order lifecycle tied to authenticated customers. The production customer-order view filters by the signed-in subject, so application roles need no direct access to `temenin_demo`. Partner identity uses one shared catalog table. The seed remains explicit and is only for an approved non-production database.

Run the migrations and seed from the repository root:

```sh
npm run db:migrate
npm run db:seed
```

The seed is idempotent and restores the prototype snapshot values when rerun, so avoid rerunning it after editing prototype content. The scripts read `.env` without printing values and connect from Node using the `pg` driver; a local `psql` installation is not needed. They prefer `MIGRATION_DATABASE_URL`; if it is empty, they use `POSTGREST_DB_URI`. The selected role needs the privileges required by each migration. Run `npm run db:migrate` and review its output before `npm run db:seed`; the seed requires consolidated migrations 0001 and 0002. Migration files are checksummed and applied once. `db:seed` is idempotent and never runs during app startup or Docker deployment.

Migration `0023_legacy_admin_login_wrapper.sql` adds a one-argument `lookup_admin_password(p_email)` wrapper that delegates to the two-argument function with the fixed source `legacy-build`. It keeps application builds deployed before `0022` able to log in during a rolling deploy without letting their failed attempts lock the per-source bucket used by the new build. Remove it once every instance runs the new build.

`npm run db:apply-0022` is the operator flow for migration `0022` (single active order and per-source admin login lockout). Without flags it only inspects the database and reports whether the migration, index, and function are present; with `--yes` it dumps `temenin_api`, `temenin_private`, `temenin_meta`, and `temenin_demo` to `backups/` (mode 0600), verifies the dump can be listed by `pg_restore`, aborts when a customer has more than one active order, runs `scripts/db.mjs migrate`, and checks PostgREST exposes `lookup_admin_password(p_email, p_source)`. Use `--docker <container>` when `pg_dump` is not installed on the host but a local PostgreSQL container serves the same database. The dump listing is not a full restore test, and the script never prints the database URL.

## Configure and run

Copy `.env.example` to the untracked `.env` and fill it with values supplied for the target environment. Required values are:

- `APP_ORIGIN`: the exact public origin, without a path.
- `POSTGREST_URL`: the PostgREST HTTP base URL reachable by Astro. Docker Compose sets the internal service URL for the container; when running `npm run dev` on the host, set the host-reachable URL here.
- `POSTGRES_NETWORK`: the existing Docker network that can reach the approved PostgreSQL service.
- `POSTGREST_DB_URI`: database connection for host runs (`npm run postgrest`, migration scripts) and approved database.
- `POSTGREST_DOCKER_DB_URI`: the same database connection using the address reachable from the Compose PostgREST container. If PostgreSQL runs directly on the Linux host, use `host.docker.internal:<host-port>` (Compose maps this name to the host gateway); if PostgreSQL is another container on the shared Docker network, use that container's service name and port, such as `postgres18:5432`.
- `MIGRATION_DATABASE_URL`: optional separate database-operator connection; migration scripts fall back to `POSTGREST_DB_URI` if it is empty.
- `POSTGREST_JWT_SECRET` and `OTP_PEPPER`: separate randomly generated secrets of at least 32 bytes.
- `SMTP_URL` and `EMAIL_FROM`: details from the selected email provider.

Customer OTP request throttling is enforced atomically by Postgres per role and email: the first request for an eligible address is processed immediately, then retries wait 1 minute, 3 minutes, and 5 minutes. Later retries keep the 5-minute wait. The hourly cap defaults to 5 and can only be lowered. This does not rate-limit requests spread across many different email addresses; a trusted client-IP limit needs the VPS proxy's forwarding configuration.

The sample leaves service addresses, provider settings, and secrets blank. Generate `.env` locally or on the VPS and keep it out of Git. For HTTPS, terminate TLS using the VPS's approved reverse proxy and set `APP_ORIGIN` to that origin. In Compose, the app listens on port 4321 inside the container and publishes to `APP_BIND_ADDRESS:4322` on the host; point the reverse proxy at that host port. The checked-in compose file uses the existing external Docker network and contains no PostgreSQL service or volume. Partner image uploads are stored separately in the `temenin_uploads` Docker volume; host development stores them under the ignored `uploads/` directory. Uploaded JPG and WebP files are limited to 5 MB and retain `/images/...` URLs accepted by the current database constraint. Keep the Docker volume when recreating the app container so uploaded images remain available.

The HTTP-only Nginx site for `temenin.pemdeslobar.com` is in `deploy/nginx/temenin.pemdeslobar.com.conf`; copy it into `sites-available`, enable it, then run `nginx -t` and reload Nginx. It proxies to `127.0.0.1:4322`, supports order WebSockets and Certbot's HTTP challenge, and sets CSP and other security headers. Use Certbot to add TLS after DNS points to the VPS. Afterward, add `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;` inside Certbot's HTTPS server block. Only enable `includeSubDomains` if every nested subdomain will use HTTPS. A+ cannot be verified on this HTTP-only configuration: HSTS is valid only after HTTPS is active, and the live domain must be scanned after Certbot configures TLS.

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



## Checks

```sh
npm test
npm run build
npm run db:migrate
npm run db:seed
```

Email delivery and database-backed OTP/session behavior require the configured email service and approved migration; they have not been verified against the configured services.

## Jurnal transaksi pesanan

Setelah operator menerapkan skema konsolidasi di migrasi 0002, buka **Admin → Keuangan**. Catat pembayaran yang sudah diverifikasi, refund yang sudah keluar, dan transfer ke mitra berdasarkan bukti. Gunakan nomor pesanan dari sumber transaksi sebenarnya dan referensi bukti unik. Nomor pesanan dicatat manual karena belum ada checkout yang menyimpan pesanan riil. Pesanan demo tidak dimasukkan otomatis ke jurnal.

- Pembayaran mencatat debit Kas/Bank, kredit pendapatan fee, dan kredit saldo mitra. Sistem menyimpan fee yang berlaku saat pembayaran dicatat. Potongan tetap dibatasi sebesar pembayaran.
- Refund mengurangi Kas/Bank dan membalik fee dan bagian mitra secara proporsional berdasarkan pembayaran asli. Refund setelah pencairan dapat membuat saldo mitra untuk pesanan negatif.
- Pencairan mengurangi saldo mitra dan Kas/Bank. Satu transfer boleh dicatat bertahap per pesanan dengan referensi unik per alokasi, misalnya nomor transfer ditambah nomor pesanan.
- Untuk koreksi, buat **Jurnal pembalik** dengan referensi koreksi dan nomor jurnal asli. Balik transaksi aktif terbaru pada pesanan terlebih dahulu. Jurnal asli tetap tersimpan.
- Dari **Admin → Mitra → Detail → Akses laporan**, admin menautkan profil mitra ke akun email OTP yang identitasnya sudah diverifikasi. Mitra masuk melalui **Laporan Mitra** di `/mitra/laporan` dan hanya bisa melihat transaksi profil yang tertaut.

Laporan ini merangkum transaksi pesanan yang telah diposting. Untuk memastikan kelengkapan, cocokkan referensi dan nominal di jurnal dengan mutasi bank serta bukti refund dan transfer. Simpan bukti asli di sumbernya. Temenin menyimpan referensi bukti dan jejak pencatatan.

Tes integrasi jurnal ada di `test/order-accounting.sql`. Jalankan dengan `psql -v ON_ERROR_STOP=1 -f test/order-accounting.sql` setelah seluruh migrasi berhasil di database uji terisolasi.
