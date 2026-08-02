import { describe, it, expect } from 'vitest';
import { buildApp } from '../src/app.js';

const env = { DATABASE_URL:'postgres://x:x@localhost:5432/x', SESSION_SECRET:'12345678901234567890123456789012', GOOGLE_CLIENT_ID:'', GOOGLE_CLIENT_SECRET:'', STRIPE_SECRET_KEY:'x', STRIPE_WEBHOOK_SECRET:'x', STRIPE_PRICE_PRO:'x', STRIPE_PRICE_PLUS:'x', WEB_ORIGIN:'http://localhost:5173' };
Object.assign(process.env, env);
const pool = { query: async () => ({ rowCount: 0, rows: [] }) } as any;

describe('auth routes', () => {
  it.each([
    [{ password: 'long-enough-password' }],
    [{ email: 'not-an-email', password: 'long-enough-password' }],
    [{ email: 'a@example.com', password: 'short' }],
  ])('rejects invalid register payload with 400', async body => {
    const res = await buildApp({ pool }).inject({ method:'POST', url:'/auth/register', payload:body });
    expect(res.statusCode).toBe(400);
  });
  it('rejects invalid login payload with 400', async () => {
    const res = await buildApp({ pool }).inject({ method:'POST', url:'/auth/login', payload:{ email:'bad', password:'short' } });
    expect(res.statusCode).toBe(400);
  });
  it('requires a session for me', async () => expect((await buildApp({ pool }).inject('/auth/me')).statusCode).toBe(401));
  it('keeps Google unavailable when credentials are unset', async () => {
    expect((await buildApp({ pool }).inject('/auth/google')).statusCode).toBe(503);
    expect((await buildApp({ pool }).inject('/auth/google/callback?code=x&state=y')).statusCode).toBe(503);
  });
  it('rejects OAuth state mismatch', async () => {
    const configured = { ...env, GOOGLE_CLIENT_ID:'client', GOOGLE_CLIENT_SECRET:'secret' };
    Object.assign(process.env, configured);
    const res = await buildApp({ pool }).inject('/auth/google/callback?code=x&state=y');
    expect(res.statusCode).toBe(400);
    Object.assign(process.env, env);
  });
});
