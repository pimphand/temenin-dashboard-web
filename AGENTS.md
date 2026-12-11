@/Users/admin/.codex/RTK.md

# Repository Guidelines

## Structure

- `src/pages/` contains the customer page, customer login, admin login/dashboard, and server API routes.
- `src/lib/` contains OTP, email, PostgREST, session, and security helpers; `src/middleware.js` enforces route roles.
- `db/migrations/` contains additive database changes. Review the target schema and backup before an operator applies a migration.
- `db/seeds/` contains explicit, non-production seed data. Prototype seed rows stay in the isolated `temenin_demo` schema and are never loaded automatically.
- `compose.yaml` runs the app and PostgREST on the inspected external Docker network; it does not define PostgreSQL or a database volume.

## Commands

- `npm run dev` starts Astro on port 4321.
- `npm test` runs the Node.js security tests.
- `npm run build` builds the standalone Node server.
- `npm run db:migrate` applies unapplied SQL migrations using the Node `pg` driver and connection in `.env`.
- `npm run db:seed` applies explicit seed data using the Node `pg` driver and connection in `.env`.
- `docker compose up --build -d` starts the app and PostgREST after `.env` and existing network/database settings are approved.

## Implementation Rules

- Use JavaScript modules and follow the existing Astro formatting.
- Read and write customer or admin data through server-side PostgREST calls. Keep credentials out of tracked files and browser responses.
- Enforce customer/admin roles in middleware, each protected endpoint, and database access policies.
- Customer accounts use email OTP; admin accounts use passwords and separate sessions. Provision admin passwords through the operator script; never add an admin registration route.
- Render empty states until an approved data source exists. Keep runtime UI free of static account, service, order, payment, or interaction records.
- Store image files under `public/images/`; database and seed payloads contain URL paths only, never image bytes or base64 data URIs.
- Keep direct access to `temenin_demo` revoked. Expose only approved public fields through narrow read-only views in `temenin_api`; do not grant app roles direct access to the demo schema.
- Keep `.env` untracked. Do not start or recreate the existing PostgreSQL service from this repository.

## Checks

Run `npm test` and `npm run build` after code changes. There is no configured browser test suite. Database and email flows require approved external configuration.
