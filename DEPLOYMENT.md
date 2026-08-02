# Deployment guide

## Architecture

Axiom is an npm-workspaces monorepo: `apps/web` is the Vite React client, `apps/api` is a stateless Fastify REST API, and `packages/shared` contains shared Zod contracts. Use managed PostgreSQL for durable data. Email sessions use secure, HttpOnly cookies; Google OAuth is optional.

## Environment

| Variable | Required | Purpose |
|---|---:|---|
| DATABASE_URL | yes | Managed PostgreSQL connection string |
| API_PORT | no | API listen port (default 8099) |
| WEB_ORIGIN | yes | Browser origin for CORS/OAuth redirects |
| SESSION_SECRET | yes | Session signing/secret material (32+ chars) |
| COOKIE_SECURE | no | Set `true` over HTTPS |
| GOOGLE_CLIENT_ID | no | Google OAuth client ID |
| GOOGLE_CLIENT_SECRET | no | Google OAuth client secret |
| STRIPE_SECRET_KEY | planned | Stripe server key |
| STRIPE_WEBHOOK_SECRET | planned | Stripe webhook signing secret |
| STRIPE_PRICE_PRO | planned | Pro price ID |
| STRIPE_PRICE_PLUS | planned | Plus price ID |
| VITE_API_URL | no | API URL used by the web client |

## Build, migrate, run

```bash
npm ci
npm run build -w @axiom/shared
npm run build -w @axiom/api
npm run build -w @axiom/web
npm run db:migrate
npm run dev:api # or node apps/api/dist/src/server.js
```

Run migrations in filename order against managed Postgres. Do not commit `.env` or credentials.

## Docker

`Dockerfile.api` and `Dockerfile.web` use multi-stage builds and non-root runtime users. Build with `docker build -f Dockerfile.api .` or `docker build -f Dockerfile.web .`; Docker is not available in the current verification environment, so these files were inspected but not executed.

## CI/CD

`.github/workflows/ci.yml` runs npm ci, all three workspace builds, and tests on pushes and pull requests to `main`. It activates once this repository is connected to GitHub. Deployment remains planned until a hosting target and credentials are provided.

## Scaling notes

Keep API instances stateless and scale horizontally behind a load balancer. Use a managed Postgres pooler and bounded per-process pools; add indexes and read replicas as traffic grows. Cache safe, frequently-read data, keep rate limits distributed (Redis or an edge provider), and move long AI/report jobs to a durable queue. Add metrics, tracing, backups, and restore drills before tens of thousands of users.

## Verification status

Local TypeScript builds and tests are the source of truth for this pass. Database-dependent behavior is covered with mocked/unreachable DB tests and returns 503 cleanly; a live database, Docker daemon, connected GitHub repository, and deployment target were unavailable, so those integrations remain unverified.
