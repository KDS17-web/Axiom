import { describe, it, expect, beforeEach } from 'vitest';
import { buildApp } from '../src/app.js';
Object.assign(process.env, { DATABASE_URL:'postgres://x:x@localhost:5432/x', SESSION_SECRET:'12345678901234567890123456789012', GOOGLE_CLIENT_ID:'', GOOGLE_CLIENT_SECRET:'', STRIPE_SECRET_KEY:'x', STRIPE_WEBHOOK_SECRET:'x', STRIPE_PRICE_PRO:'x', STRIPE_PRICE_PLUS:'x', WEB_ORIGIN:'http://localhost:5173' });
const testEnv = { DATABASE_URL:'postgres://x:x@localhost:5432/x', SESSION_SECRET:'12345678901234567890123456789012', GOOGLE_CLIENT_ID:'', GOOGLE_CLIENT_SECRET:'', STRIPE_SECRET_KEY:'x', STRIPE_WEBHOOK_SECRET:'x', STRIPE_PRICE_PRO:'x', STRIPE_PRICE_PLUS:'x', WEB_ORIGIN:'http://localhost:5173' };
const ensureEnv = () => Object.assign(process.env, testEnv);
const pool = { query: async () => ({ rowCount: 0, rows: [] }) } as any;

describe('quality rails', () => {
  beforeEach(ensureEnv);
  it('returns consistent JSON 404 errors', async () => {
    const res = await buildApp({ pool }).inject('/does-not-exist');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });
  it('rate limits a burst when the test limit is configured', async () => {
    const app = buildApp({ pool });
    await app.register((instance) => instance.get('/test-limited', { config: { rateLimit: { max: 2, timeWindow: '1 minute' } } }, async () => ({ ok: true })));
    const statuses = await Promise.all(Array.from({ length: 4 }, () => app.inject('/test-limited').then((r) => r.statusCode)));
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0);
  });
  it('privacy endpoints require authentication', async () => {
    const app = buildApp({ pool });
    expect((await app.inject('/privacy/export')).statusCode).toBe(401);
    expect((await app.inject({ method: 'DELETE', url: '/privacy/account', headers: { 'content-type': 'application/json' }, payload: {} })).statusCode).toBe(401);
  });
  it('privacy returns 503 when DB is unavailable', async () => {
    const unavailable = { query: async () => { throw new Error('offline'); } } as any;
    const res = await buildApp({ pool: unavailable }).inject({ url: '/privacy/export', headers: { cookie: 'axiom_session=token' } });
    expect(res.statusCode).toBe(503);
  });
  it('privacy account rejects invalid input after auth', async () => {
    const authenticated = { query: async (sql: string) => sql.includes('sessions') ? { rowCount: 1, rows: [{ user_id: 'u1' }] } : { rowCount: 0, rows: [] } } as any;
    const res = await buildApp({ pool: authenticated }).inject({ method: 'DELETE', url: '/privacy/account', headers: { cookie: 'axiom_session=token', 'content-type': 'application/json' }, payload: 'bad' });
    expect(res.statusCode).toBe(400);
  });
});
