import { describe, it, expect } from 'vitest';
import { buildApp } from '../src/app.js';

// Full env so parseEnv() passes; no live database is required for these tests.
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

describe('GET /health', () => {
  it('returns 200 with db up when the database responds', async () => {
    const pool = { query: async () => ({}) } as any;
    const res = await buildApp({ pool }).inject('/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', db: 'up' });
  });

  it('returns 503 with db down when the database is unreachable (no live DB needed)', async () => {
    const pool = {
      query: async () => {
        throw new Error('connection refused');
      },
    } as any;
    const res = await buildApp({ pool }).inject('/health');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'error', db: 'down' });
  });
});
