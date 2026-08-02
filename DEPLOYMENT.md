# Axiom deployment

## Unified public sandbox deployment (current)

`https://axiomai.ctonew.app` is a single-origin deployment. The Bun server in
`/home/team/shared/site/serve.ts` binds `0.0.0.0:3000` and serves the TanStack
marketing SSR pages, the Vite SPA (`/login`, `/signup`, `/dashboard` and
`/assets`), and proxies API paths (`/auth/*`, `/insights/*`, `/billing/*`,
`/health`, `/privacy/export`, `/privacy/account`) to a supervised Fastify child
on `127.0.0.1:8099`. Proxy requests preserve method, headers, cookies, and the
raw request stream, including Stripe webhook bytes.

The child receives an explicit allow-list parsed from `/home/team/shared/axiom/.env`:
DB/session/Stripe/optional Google values, `API_PORT=8099`, `API_HOST=127.0.0.1`,
`WEB_ORIGIN=https://axiomai.ctonew.app`, and `PATH`; it does not inherit sandbox
`PORT` or unrelated environment values. It is restarted with backoff up to five
retries and logs to `site/.run/api.log`.

### Republish

```bash
cd /home/team/shared/axiom
unset DATABASE_URL PORT
export npm_config_cache=/var/lib/npm-cache
VITE_API_URL= npm run build -w @axiom/web
npm run build -w @axiom/api
cd /home/team/shared/site
bun run publish
```

The publish script rebuilds marketing, takes over port 3000, waits for the API,
and starts the unified server. Do not commit `.env` or generated `dist` output.

Stripe webhook URL: `https://axiomai.ctonew.app/billing/webhook` with
`checkout.session.completed`, subscription updates/deletes, and payment failure
events. Keep its signing secret in `STRIPE_WEBHOOK_SECRET`.

## Scale-out path (future)

Railway configs remain in the repository as the future API/web scale-out path.
When using separate services, set `VITE_API_URL` to the API origin and
`WEB_ORIGIN` to the web origin; inject secrets in the hosting platform.

## Verification

The API health response should be HTTP 200 with `{ "status": "ok", "db": "up" }`.
Exercise registration/login, `/auth/me`, insights, billing status, privacy
endpoints, logout, and signed webhooks over the public origin after each publish.
