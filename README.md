# Axiom foundation

Lightweight npm-workspaces monorepo: Vite/React web, Fastify API, shared Zod contracts.

## Dashboard & AI insights

The protected `/dashboard` workspace provides Overview, Insights, and Settings. Insights accepts a JSON array of account rows and calls `POST /insights/analyze`; it returns a summary, deterministic risk scores/reasons, snapshot changes, and personalized follow-up drafts. The UI keeps the last result in local state, so the demo works without persistence.

Payload: `{ accounts: [{ name, email?, lastActivity?, engagementScore?, paymentStatus?, plan?, notes? }], previousAccounts?: [...] }`. `name` is required; other fields are optional and bounded. CSV can be transformed into this small JSON shape at the input boundary.

The pure engine is `apps/api/src/insights/engine.ts` (`analyzeAccounts`), deliberately isolated from Fastify, database, and network I/O. This is the LLM swap point: a future provider adapter can implement the same typed `InsightResults` contract while the route and dashboard remain unchanged. v1 uses rule scoring and templates only; no API keys or external model calls.

## Prerequisites

Node 20+, npm 10+. Copy `.env.example` to `.env` and fill in real values. `VITE_API_URL` defaults to `http://localhost:8099` (API can be configured independently).

## Environment & disk

This machine's `/home` volume is only **300M**, so dependencies must never land there. node_modules is bind-mounted to `/var/lib/axiom-deps/node_modules`; npm cache is `/var/lib/npm-cache`. Docker is not available here. The database is managed Postgres; `/health` and DB-dependent routes return 503 until reachable.

## Run

`npm install`, then `npm run dev:api` and `npm run dev:web`. API routes include email auth (`/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`), Google OAuth, and authenticated `/insights/analyze`. `npm test` runs API unit tests and shared type-check. Production builds: `npm run build -w @axiom/shared && npm run build -w @axiom/api && npm run build -w @axiom/web`.

## Quality rails

CI is defined in `.github/workflows/ci.yml` and runs on pushes and pull requests to `main`; it activates once this repository is connected to GitHub. See `DEPLOYMENT.md` for the architecture, complete environment table, Docker usage, and scaling guidance.

## Database migrations

Apply `db/migrations/*.sql` in filename order with `npm run db:migrate`. Auth requires migrations before use.

## Stripe billing

Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, and `STRIPE_PRICE_PLUS` in the API environment. Pro is $29/month and Plus is $79/month. Owners/admins use `/billing/checkout` to create a Stripe Checkout subscription and `/billing/portal` to manage an existing subscription. Stripe webhook events at `/billing/webhook` synchronize the `subscriptions` row and `/billing/status` exposes the current plan. Canceled subscriptions retain their plan label but have status `canceled`; a new checkout can be started afterward.
