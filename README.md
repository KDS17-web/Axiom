# Axiom foundation

Lightweight npm-workspaces monorepo: Vite/React web, Fastify API, shared Zod contracts.

## Prerequisites

Node 20+, npm 10+. Copy `.env.example` to `.env` and fill in real values.

## Environment & disk

This machine's `/home` volume is only **300M**, so dependencies must never land there:

- **node_modules is a bind mount** to `/var/lib/axiom-deps/node_modules` (off `/home`, on the overlay disk). Re-establish it after a machine restart:
  ```sh
  mkdir -p /var/lib/axiom-deps/node_modules /home/team/shared/axiom/node_modules
  sudo mount --bind /var/lib/axiom-deps/node_modules /home/team/shared/axiom/node_modules
  ```
  Sandbox/machine restarts can wipe `/var/lib` entirely — if `node_modules` is empty afterwards, re-establish the mount and re-run `npm install` (the lockfile is committed; the cache rebuilds).
- **npm cache lives at `/var/lib/npm-cache`** — export it in every shell before `npm install`:
  ```sh
  export npm_config_cache=/var/lib/npm-cache
  ```
- **Docker is not available** on this machine (the daemon cannot start: "Devices cgroup isn't mounted"). `docker-compose.yml` / `Dockerfile.*` are kept for other environments only.
- The database is a **managed Postgres** (Neon) reached via `DATABASE_URL` in `.env` — there is no local Postgres. The API reports `db: down` in `/health` until a reachable `DATABASE_URL` is configured.

## Database migrations

Apply `db/migrations/*.sql` in filename order. The runner is idempotent: it creates a `schema_migrations` table, applies each file inside its own transaction, and skips files already recorded — safe to run on every deploy/CI.

```sh
npm run db:migrate
```

`scripts/migrate.mjs` reads `DATABASE_URL` from the environment, falling back to `.env`. Neon connection strings (`sslmode=require`) work as-is.

## Run

`npm install`, then:

- `npm run dev:api` — API on port 8080
- `npm run dev:web` — web app on port 5173 (Vite)
- `npm test` — API unit tests + shared type-check (passes without a live DB)
- `npm run build -w @axiom/shared && npm run build -w @axiom/api && npm run build -w @axiom/web` — production builds

## Structure

`apps/api` modular Fastify service; `apps/web` Vite frontend; `packages/shared` schemas; `db/migrations` PostgreSQL. Tables use UUIDs, FK indexes and safe deletes; design is RLS-friendly because tenant access is scoped through org_members/org_id. Enable policies in the auth task.

## Auth

Email/password endpoints: `POST /auth/register` (`email`, `password` 10+ chars, `name`), `POST /auth/login`, `POST /auth/logout`, and `GET /auth/me`. Auth responses set an HttpOnly, SameSite=Lax cookie containing a random 32-byte token; only its SHA-256 hash is stored in `sessions`, with a 30-day expiry. Set `COOKIE_SECURE=true` in HTTPS deployments. Auth routes are rate limited and audit register/login/logout events.

Google endpoints are `GET /auth/google` and `/auth/google/callback`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` plus the registered callback URL to enable them; otherwise they return 503. The API uses `WEB_ORIGIN` for callback construction. Org membership roles are owner/admin/member and are exposed by `/auth/me`; use `requireAuth` and `requireRole` from `apps/api/src/modules/auth.ts` for future modules.

The web app provides `/login` and `/signup` pages and uses credentialed fetches. Run migrations with `npm run db:migrate` before using auth.
