# Deployment guide

Axiom is an npm-workspaces monorepo with a Fastify API (`apps/api`), Vite client (`apps/web`), and shared contracts. Docker is intentionally not run in this environment; Dockerfiles and hosting manifests were inspected against the repository's build output.

## Environment variables

Set these in the API service (never commit values):

| Variable | API | Web | Purpose |
|---|---:|---:|---|
| `DATABASE_URL` | required | — | Managed PostgreSQL connection string |
| `SESSION_SECRET` | required | — | At least 32 random characters |
| `WEB_ORIGIN` | required | — | Deployed web origin, including scheme |
| `GOOGLE_CLIENT_ID` | optional | — | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | optional | — | Google OAuth client secret |
| `STRIPE_SECRET_KEY` | required when billing enabled | — | Stripe server key |
| `STRIPE_WEBHOOK_SECRET` | required when billing enabled | — | Signing secret for `/webhooks/stripe` |
| `STRIPE_PRICE_PRO` | required when billing enabled | — | Stripe Pro price ID |
| `STRIPE_PRICE_PLUS` | required when billing enabled | — | Stripe Plus price ID |
| `PORT` | injected | — | Railway/Render listen port; do not override in production |
| `API_PORT` | optional | — | Local fallback only; default `8081` |
| `COOKIE_SECURE` | optional | — | Set `true` for HTTPS |
| `VITE_API_URL` | — | required at build time | Public API URL embedded into the Vite bundle |

## Railway playbook (primary)

1. Create a Railway project and connect the GitHub repository/`master` branch.
2. Add two services from the repository. Name them `api` and `web`; `railway.json` documents both service definitions. For `api`, select `Dockerfile.api`; for `web`, select `Dockerfile.web`.
3. In the `api` service, set every API variable in the table above. Railway supplies `PORT`; leave it enabled. Set `WEB_ORIGIN` to the eventual web URL initially if known, then update it after web deployment.
4. Deploy `api`. Confirm Railway's generated URL and `GET https://<api>/health`.
5. Run migrations against production PostgreSQL: from a trusted shell with the production `DATABASE_URL`, run `npm ci`, then `npm run db:migrate`. Do not use a local or development URL.
6. In the `web` service, set `VITE_API_URL=https://<api>` before its build. Deploy/redeploy web, then note `https://<web>`.
7. Update API `WEB_ORIGIN=https://<web>` and redeploy API. This is required for CORS and OAuth redirects.
8. In Stripe Dashboard, add `https://<api>/webhooks/stripe` as a webhook endpoint with these five events: `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, and `invoice.payment_failed`. Save the resulting signing secret as `STRIPE_WEBHOOK_SECRET`.
9. In the Google OAuth client, add the deployed API callback URL (the API's Google OAuth callback endpoint, under the deployed API origin) to Authorized redirect URIs. Keep the web origin in `WEB_ORIGIN`.

## Render playbook (fallback)

1. Create a Render Blueprint from the repository. Render reads `render.yaml` and creates `axiom-api` (Docker) and `axiom-web` (static site).
2. Enter secret values when prompted for API `DATABASE_URL`, `SESSION_SECRET`, `WEB_ORIGIN`, Google values, and all `STRIPE_*` values. Render injects the API `PORT`; keep `API_PORT` only as the documented local fallback.
3. Deploy `axiom-api` from `Dockerfile.api`, wait for it to become healthy, and record its `https://<api>` URL.
4. Run `npm ci` and `npm run db:migrate` from a trusted shell using the production `DATABASE_URL`.
5. Set web `VITE_API_URL=https://<api>` in Render's static-site environment, then trigger a new web build. `render.yaml` publishes `apps/web/dist`.
6. Set API `WEB_ORIGIN=https://<web>` to the Render static-site URL and redeploy API.
7. Register `https://<api>/webhooks/stripe` in Stripe with the same five events listed above and save its signing secret as `STRIPE_WEBHOOK_SECRET`.
8. Add the deployed API Google OAuth callback URL to the Google OAuth client's Authorized redirect URIs.

## Post-deploy smoke checklist

- `GET https://<api>/health` returns HTTP 200 and `{ "status": "ok", "db": "up" }`.
- Sign up one real user through the deployed web app.
- Confirm `/auth/me` works in the authenticated browser session.
- Submit representative accounts to `/insights/analyze`; it returns HTTP 200 and an insights result.
- Confirm Google OAuth, CORS, session cookies, and Stripe webhook delivery if those credentials are enabled.

## Local build and verification

```bash
npm ci
npm run build -w @axiom/shared
npm run build -w @axiom/api
npm run build -w @axiom/web
npm test
```

The API output is `apps/api/dist/src/server.js`. Both Dockerfiles use non-root runtime users. The API listens on injected `PORT` (local fallback `8081`); the web runtime listens on injected `PORT` and serves the Vite output. Live verification against a real database is still pending `DATABASE_URL`.

## Stripe webhooks

In the Stripe Dashboard, create a webhook endpoint at `https://<api-host>/billing/webhook` and subscribe to `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, and `invoice.payment_failed`. Put its signing secret in `STRIPE_WEBHOOK_SECRET`. Use test-mode `sk_test_`/`whsec_` keys and test price IDs for staging; switch all Stripe keys and price IDs together for live mode.
