import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { cookieValue, hash } from './auth.js';

const emptyInput = z.object({}).strict().optional();

async function loadUser(pool: Pool, req: FastifyRequest, reply: FastifyReply) {
  const token = cookieValue(req);
  if (!token) { reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }); return null; }
  try {
    const result = await pool.query('SELECT user_id FROM sessions WHERE id=$1 AND expires_at>now()', [hash(token)]);
    if (!result.rowCount) { reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }); return null; }
    return String(result.rows[0].user_id);
  } catch { reply.code(503).send({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Service unavailable' } }); return null; }
}

export function registerPrivacy(app: FastifyInstance, pool: Pool) {
  app.get('/privacy/export', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const userId = await loadUser(pool, req, reply); if (!userId) return;
    try {
      const [profile, memberships, auditLogs] = await Promise.all([
        pool.query('SELECT id,email,name,created_at,updated_at FROM users WHERE id=$1', [userId]),
        pool.query('SELECT o.id,o.name,m.role,m.created_at FROM org_members m JOIN orgs o ON o.id=m.org_id WHERE m.user_id=$1', [userId]),
        pool.query('SELECT id,action,entity_type,entity_id,metadata,created_at FROM audit_logs WHERE actor_id=$1 ORDER BY created_at DESC', [userId]),
      ]);
      return { profile: profile.rows[0] ?? null, orgs: memberships.rows, audit_logs: auditLogs.rows };
    } catch { return reply.code(503).send({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Service unavailable' } }); }
  });

  app.delete('/privacy/account', { config: { rateLimit: { max: 3, timeWindow: '1 hour' } } }, async (req, reply) => {
    const userId = await loadUser(pool, req, reply); if (!userId) return;
    const parsed = emptyInput.safeParse(req.body); if (!parsed.success) return reply.code(400).send({ error: { code: 'INVALID_INPUT', message: 'Invalid input' } });
    // Deleting the user alone orphans the orgs they own (org_members rows cascade
    // away, but the orgs themselves survive). Delete owned orgs first, inside a
    // transaction: org deletion cascades their memberships and subscriptions.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM orgs WHERE id IN (SELECT org_id FROM org_members WHERE user_id=$1 AND role=$2)', [userId, 'owner']);
      await client.query('DELETE FROM users WHERE id=$1', [userId]);
      await client.query('COMMIT');
      reply.header('set-cookie', 'axiom_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
      return { ok: true };
    } catch {
      await client.query('ROLLBACK').catch(() => {});
      return reply.code(503).send({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Service unavailable' } });
    } finally {
      client.release();
    }
  });
}
