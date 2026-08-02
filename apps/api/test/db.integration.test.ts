import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { buildApp } from '../src/app.js';

/**
 * LIVE database integration tests.
 *
 * These run against the REAL PostgreSQL database (Neon) whose connection
 * string lives in the repo-root .env file. The shell environment may carry a
 * stale/invalid DATABASE_URL, so we load .env here and force-set it into
 * process.env (each vitest file runs in its own forked process, so this does
 * not affect the mock-pool unit tests in sibling files).
 *
 * Every user created here uses a throwaway `verify-*@axiom.test` address and
 * is removed afterward (via the privacy endpoint and a direct-SQL sweep).
 */
const envFile = new URL('../../../.env', import.meta.url);

function loadDotEnvFile(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of readFileSync(envFile, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const env = loadDotEnvFile();
Object.assign(process.env, env);

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const uniqueEmail = () =>
  `verify-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@axiom.test`;
const PASSWORD = 'verify-password-123';

/** Extract the raw axiom_session cookie value from an inject() response. */
const sessionCookie = (res: { headers: Record<string, unknown> }): string => {
  const setCookie = String(res.headers['set-cookie'] || '');
  const match = setCookie.match(/axiom_session=([^;]+)/);
  if (!match) return '';
  return `axiom_session=${match[1]}`;
};

describe('live DB integration (real Neon PostgreSQL)', () => {
  beforeAll(async () => {
    await pool.query('SELECT 1'); // fail fast if the DB is unreachable
  });

  afterAll(async () => {
    // Safety-net cleanup for any throwaway users created in this file.
    try {
      await pool.query("DELETE FROM users WHERE email LIKE 'verify-%@axiom.test'");
    } catch {
      // best effort
    }
    await pool.end();
  });

  it('health reports db up against the real database', async () => {
    const app = buildApp({ pool });
    const res = await app.inject('/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', db: 'up' });
  });

  it('register -> login -> me -> logout end-to-end', async () => {
    const app = buildApp({ pool });
    const email = uniqueEmail();

    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: PASSWORD, name: 'Verify User' },
    });
    expect(reg.statusCode).toBe(201);
    const regBody = reg.json();
    expect(regBody.user.email).toBe(email);
    expect(regBody.orgs).toHaveLength(1);
    expect(regBody.orgs[0].role).toBe('owner');
    const ck = sessionCookie(reg);
    expect(ck).toContain('axiom_session=');

    const me = await app.inject({ url: '/auth/me', headers: { cookie: ck } });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe(email);
    expect(me.json().orgs[0].role).toBe('owner');

    const logout = await app.inject({ method: 'POST', url: '/auth/logout', headers: { cookie: ck } });
    expect(logout.statusCode).toBe(200);
    expect(logout.json()).toEqual({ ok: true });

    const meAfter = await app.inject({ url: '/auth/me', headers: { cookie: ck } });
    expect(meAfter.statusCode).toBe(401);
  });

  it('duplicate email register returns 409', async () => {
    const app = buildApp({ pool });
    const email = uniqueEmail();
    const first = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: PASSWORD },
    });
    expect(first.statusCode).toBe(201);

    const dup = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: PASSWORD },
    });
    expect(dup.statusCode).toBe(409);
  });

  it('wrong password returns 401; correct password logs in', async () => {
    const app = buildApp({ pool });
    const email = uniqueEmail();
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: PASSWORD },
    });
    expect(reg.statusCode).toBe(201);

    const wrong = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: 'verify-password-nope' },
    });
    expect(wrong.statusCode).toBe(401);

    const good = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: PASSWORD },
    });
    expect(good.statusCode).toBe(200);
    expect(good.json().user.email).toBe(email);
  });

  it('audit_logs rows are written for register and login', async () => {
    const app = buildApp({ pool });
    const email = uniqueEmail();
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: PASSWORD, name: 'Audit User' },
    });
    expect(reg.statusCode).toBe(201);
    const userId = reg.json().user.id;
    const ck = sessionCookie(reg);

    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: PASSWORD },
    });
    expect(login.statusCode).toBe(200);

    const { rows } = await pool.query(
      'SELECT action FROM audit_logs WHERE actor_id=$1 ORDER BY created_at',
      [userId]
    );
    const actions = rows.map((r) => r.action);
    expect(actions).toContain('register');
    expect(actions).toContain('login');
  });

  it('insights analyze writes an audit row and returns results', async () => {
    const app = buildApp({ pool });
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: uniqueEmail(), password: PASSWORD },
    });
    expect(reg.statusCode).toBe(201);
    const userId = reg.json().user.id;
    const ck = sessionCookie(reg);

    const res = await app.inject({
      method: 'POST',
      url: '/insights/analyze',
      headers: { cookie: ck },
      payload: {
        accounts: [
          { name: 'Acme Co', email: 'acme@example.com', lastActivity: '2020-01-01', engagementScore: 10, paymentStatus: 'past_due' },
          { name: 'Beta Inc', email: 'beta@example.com', lastActivity: new Date().toISOString(), engagementScore: 80, paymentStatus: 'paid' },
        ],
        previousAccounts: [],
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(typeof body.summary).toBe('string');
    expect(body.summary).toContain('2 accounts analyzed');
    expect(Array.isArray(body.atRisk)).toBe(true);
    expect(body.atRisk.length).toBeGreaterThan(0);
    expect(Array.isArray(body.followUps)).toBe(true);
    expect(body.followUps[0].accountName).toBe('Acme Co');
    expect(body.followUps[0].note).toContain('Acme Co');

    const audit = await pool.query(
      "SELECT metadata FROM audit_logs WHERE actor_id=$1 AND action='insights.analyze' ORDER BY created_at DESC LIMIT 1",
      [userId]
    );
    expect(audit.rowCount).toBe(1);
    expect(audit.rows[0].metadata.accountCount).toBe(2);
    expect(audit.rows[0].metadata.atRiskCount).toBe(body.atRisk.length);
  });

  it('privacy export returns the user data', async () => {
    const app = buildApp({ pool });
    const email = uniqueEmail();
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: PASSWORD, name: 'Export User' },
    });
    expect(reg.statusCode).toBe(201);
    const ck = sessionCookie(reg);

    const exp = await app.inject({ url: '/privacy/export', headers: { cookie: ck } });
    expect(exp.statusCode).toBe(200);
    const body = exp.json();
    expect(body.profile.email).toBe(email);
    expect(body.profile.name).toBe('Export User');
    expect(Array.isArray(body.orgs)).toBe(true);
    expect(body.orgs[0].role).toBe('owner');
    expect(Array.isArray(body.audit_logs)).toBe(true);
    expect(body.audit_logs.some((l: { action: string }) => l.action === 'register')).toBe(true);
  });

  it('privacy account delete removes the user and cascades orgs', async () => {
    const app = buildApp({ pool });
    const email = uniqueEmail();
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: PASSWORD },
    });
    expect(reg.statusCode).toBe(201);
    const userId = reg.json().user.id;
    const orgId = reg.json().orgs[0].id;
    expect(orgId).toBeTruthy();
    const ck = sessionCookie(reg);

    const del = await app.inject({
      method: 'DELETE',
      url: '/privacy/account',
      headers: { cookie: ck, 'content-type': 'application/json' },
      payload: {},
    });
    expect(del.statusCode).toBe(200);
    expect(del.json()).toEqual({ ok: true });

    const user = await pool.query('SELECT id FROM users WHERE id=$1', [userId]);
    expect(user.rowCount).toBe(0);

    const memberships = await pool.query(
      'SELECT count(*)::int AS n FROM org_members WHERE user_id=$1',
      [userId]
    );
    expect(memberships.rows[0].n).toBe(0);

    // The org the user owned must not be left behind orphaned.
    const orgs = await pool.query('SELECT id, name FROM orgs WHERE id=$1', [orgId]);
    expect(orgs.rowCount).toBe(0);
    const orgMemberships = await pool.query(
      'SELECT count(*)::int AS n FROM org_members WHERE org_id=$1',
      [orgId]
    );
    expect(orgMemberships.rows[0].n).toBe(0);
  });
});
