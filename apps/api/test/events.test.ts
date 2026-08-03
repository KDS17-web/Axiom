import { describe, it, expect } from 'vitest';
import { buildApp } from '../src/app.js';

// Full env so parseEnv() passes; no live database is required for these tests
// (the pg Pool is mocked, exactly like the sibling non-DB suites).
const env = {
  DATABASE_URL: 'postgres://x:x@localhost:5432/x',
  API_PORT: '8080',
  SESSION_SECRET: '12345678901234567890123456789012',
  GOOGLE_CLIENT_ID: 'x',
  GOOGLE_CLIENT_SECRET: 'x',
  STRIPE_SECRET_KEY: 'x',
  STRIPE_WEBHOOK_SECRET: 'x',
  STRIPE_PRICE_PRO: 'x',
  STRIPE_PRICE_PLUS: 'x',
  WEB_ORIGIN: 'http://localhost:5173',
};
Object.assign(process.env, env);

// Mock pool whose session lookup authenticates the caller: the events module
// resolves the user by querying the sessions join, so a rowCount of 1 with
// user_id/org_id makes requireAuth pass. Every other query is scripted per test.
const authedPool = (onQuery?: (sql: string, params: unknown[]) => unknown) => ({
  query: async (sql: string, params: unknown[] = []) => {
    if (sql.includes('sessions')) return { rowCount: 1, rows: [{ user_id: 'u1', org_id: 'o1' }] };
    if (onQuery) return onQuery(sql, params);
    return { rowCount: 0, rows: [] };
  },
}) as any;

describe('product event routes', () => {
  it('rejects POST /events without a valid session cookie with 401', async () => {
    const pool = { query: async () => ({ rowCount: 0, rows: [] }) } as any;
    const res = await buildApp({ pool }).inject({
      method: 'POST',
      url: '/events',
      payload: { event: 'signup_completed' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'Authentication required' });
  });

  it('rejects an unknown event name with 400 (allow-list validation)', async () => {
    const pool = authedPool();
    const res = await buildApp({ pool }).inject({
      method: 'POST',
      url: '/events',
      headers: { cookie: 'axiom_session=token' },
      payload: { event: 'not_a_product_event' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'Invalid event' });
  });

  it('records a valid event with 201 and inserts the caller org/user/event/payload', async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const pool = {
      query: async (sql: string, params: unknown[] = []) => {
        calls.push({ sql, params });
        if (sql.includes('sessions')) return { rowCount: 1, rows: [{ user_id: 'u1', org_id: 'o1' }] };
        return { rowCount: 1, rows: [] };
      },
    } as any;
    const res = await buildApp({ pool }).inject({
      method: 'POST',
      url: '/events',
      headers: { cookie: 'axiom_session=token', 'content-type': 'application/json' },
      payload: { event: 'checkout_completed', payload: { plan: 'pro', value: 29 } },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ ok: true });
    const insert = calls.find((c) => c.sql.startsWith('INSERT INTO product_events'));
    expect(insert).toBeDefined();
    expect(insert!.params).toEqual(['o1', 'u1', 'checkout_completed', { plan: 'pro', value: 29 }]);
  });

  it('returns the grouped 30-day event counts for the caller org', async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const pool = {
      query: async (sql: string, params: unknown[] = []) => {
        calls.push({ sql, params });
        if (sql.includes('sessions')) return { rowCount: 1, rows: [{ user_id: 'u1', org_id: 'o1' }] };
        return {
          rowCount: 2,
          rows: [
            { event: 'checkout_completed', count: 2 },
            { event: 'signup_completed', count: 1 },
          ],
        };
      },
    } as any;
    const res = await buildApp({ pool }).inject({
      url: '/events/summary',
      headers: { cookie: 'axiom_session=token' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      events: [
        { event: 'checkout_completed', count: 2 },
        { event: 'signup_completed', count: 1 },
      ],
    });
    const summary = calls.find((c) => c.sql.includes('GROUP BY'));
    expect(summary).toBeDefined();
    expect(summary!.params).toEqual(['o1']);
  });
});
