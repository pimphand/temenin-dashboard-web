# Architecture Summary — Temenin

## Product and principals

Temenin is an Indonesian companion-service marketplace. Customers find partners (mitra), submit a booking request, and cancel it; operators (admin) manage the catalog, order status, fee settings, and the accounting journal that pays partners. Everyone in the product is a person; there is no multi-tenant organization layer.

Principals, from lower to higher trust:

- **Anonymous visitor** — browses the public catalog (`/`), the login page, and uploaded partner images.
- **Customer** — authenticates with an emailed six-digit OTP, owns `temenin_api.orders` rows, and may hold at most one non-final order. A customer may also be *linked* to a partner profile and then read that partner's accounting report at `/mitra/laporan`.
- **Admin** — authenticates with an email and a scrypt-hashed password through a separate cookie, and is the only role allowed to write the catalog, change order status, record money, and link partner accounts.
- **Operator/DB owner** — runs migrations and `admin:set-password` outside the web app.

Protected resources are customer identity records, order rows (service text, meeting place, notes), the partner catalog, uploaded images, the fee setting, and the accounting journal.

## Stack and deployment paths

Astro 7 SSR on the Node adapter, Vue islands, Tailwind; PostgREST v16 in front of PostgreSQL with the `temenin_api`, `temenin_private`, and `temenin_meta` schemas plus an isolated `temenin_demo` snapshot schema. Session and OTP state live in `temenin_private`; the app talks to PostgREST over HTTP with short-lived HS256 JWTs it signs itself for the `temenin_anon`, `temenin_auth`, `temenin_customer` and `temenin_admin` roles. Two deployment paths exist and are both source-visible: `compose.yaml` (app + PostgREST on an external Docker network, no database service) and the `Dockerfile` standalone Node image.

Offline build/test limits: `npm test` (node --test) and `npm run build` exist and have local dependencies, but they write into the worktree and need a database for anything beyond unit tests, so they were not run as audit evidence.

## Entry surfaces

- Browser pages: `/`, `/login`, `/admin/*`, `/mitra/laporan`, `/images/partners/uploads/:filename`.
- JSON APIs under `/api/auth/{admin,customer}`, `/api/admin/*`, `/api/customer/*`, all POST/PATCH/DELETE endpoints guarded by `sameOrigin()`.
- PostgREST itself on `127.0.0.1:4323` with `PGRST_DB_ANON_ROLE=temenin_anon`.
- Operator scripts: `scripts/db.mjs` (migrate/seed), `scripts/set-admin-password.mjs`, `scripts/postgrest.mjs`.
- Environment configure every control: `POSTGREST_JWT_SECRET`, `OTP_PEPPER`, `APP_ORIGIN`, `SMTP_URL`, `UPLOAD_DIR`, `GEOCODER_URL`.

Important source-to-sink paths: OTP request → `request_otp` → email; OTP verify → `verify_otp` → `create_session`; login cookies → `lookup_session`; catalog reads → `public_partners`/`categories` views; order create → `create_customer_order`; order cancel → table PATCH under RLS; uploads → `partner-image.js` → `uploads/` → image route; accounting → `order_accounting_report`/`record_order_transaction`; reverse geocoding → outbound `fetch` to a configured geocoder.

## Trust boundaries and the strongest source-visible control

| Boundary | Strongest control |
|---|---|
| Browser → Astro route | `src/middleware.js` role gate plus `roleError()` in every handler |
| Cookie → session record | sha256 token hash, `lookup_session`, `httpOnly`, `SameSite=Strict`, `Secure` in production |
| Astro → PostgREST | app-signed short-lived JWT per role and per subject; secrets minimum 32 bytes |
| PostgREST → PostgreSQL | RLS on `customers`, `admins`, `orders`; column-level grants; `SECURITY DEFINER` RPCs with pinned `search_path` |
| App → SMTP | `ensureEmailConfiguration()` before any OTP work |
| App → filesystem | 48-hex filenames, magic-byte check, `O_EXCL` write, served with `nosniff` and a sandbox CSP |
| App → geocoder | server-side URL from env, numeric coordinates only, 1 req/s throttle, 200-entry cache |
| App → PostgREST reachability | PostgREST bound to `127.0.0.1` in compose |

## Starting paths

`src/middleware.js`, `src/lib/{session,security,http,auth,postgrest,partner-image,geocode,admin-content}.js`, `src/pages/api/**`, `src/pages/admin/**`, `src/pages/mitra/laporan.astro`, `db/migrations/0001_temenin_auth.sql`, `db/migrations/0002_demo_content.sql`, `db/migrations/0015`–`0021`, `scripts/db.mjs`, `scripts/set-admin-password.mjs`.

## Prior coverage and gaps

No prior audit ledger exists: `report/` was empty before this run and the repository has no version control, so nothing could be carried forward and no unchanged-source exclusion was applied. This run is a source-only `standard` pass executed by the parent agent without hunter or verifier sub-agents, and without target execution, so every record that needs observed runtime behaviour is `needs_validation`. Deployment facts not present in the repository — reverse-proxy body limits, rate limiting, whether PostgREST is reachable from outside the host, the admin email set, and the SMTP/geocoder providers — remain unresolved.

## Companion selection

No companion file (`WEB-PROTOCOL-AND-AUTH.md`, `CLIENT-SIDE.md`, `DATA-ISOLATION-AND-LIFECYCLE.md`, …) was selected. The reviewer read the session, CSRF, JWT, RLS and rendering code directly, and no source-visible boundary required a companion block that the ordinary attack classes did not already cover; the ledger records that decision per unit.
