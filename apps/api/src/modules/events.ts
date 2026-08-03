import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireAuth, hash } from './auth.js';

export const PRODUCT_EVENTS = ['signup_completed', 'data_connected', 'insight_viewed', 'draft_viewed', 'checkout_started', 'checkout_completed'] as const;
const input = z.object({ event: z.enum(PRODUCT_EVENTS), payload: z.record(z.unknown()).optional() });

export function registerEvents(app: FastifyInstance, pool: Pool) {
  const user = async (req: FastifyRequest, reply: FastifyReply) => {
    const token = String(req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('axiom_session='))?.split('=')[1];
    if (!token) return;
    try {
      const r = await pool.query(`SELECT u.id user_id,m.org_id FROM sessions s JOIN users u ON u.id=s.user_id JOIN org_members m ON m.user_id=u.id WHERE s.id=$1 AND s.expires_at>now()`, [hash(token)]);
      if (r.rowCount) (req as any).user = { id: r.rows[0].user_id, org_id: r.rows[0].org_id };
    } catch { return reply.code(503).send({ error: 'Service unavailable' }); }
  };
  const guard = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } }, preHandler: [user, requireAuth] };
  app.post('/events', guard, async (req, reply) => {
    const parsed = input.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid event' });
    const u = (req as any).user;
    try { await pool.query('INSERT INTO product_events(org_id,user_id,event,payload) VALUES($1,$2,$3,$4)', [u.org_id, u.id, parsed.data.event, parsed.data.payload || {}]); return reply.code(201).send({ ok: true }); }
    catch { return reply.code(503).send({ error: 'Service unavailable' }); }
  });
  app.get('/events/summary', { preHandler: [user, requireAuth] }, async (req, reply) => {
    try { const r = await pool.query("SELECT event,count(*)::int AS count FROM product_events WHERE org_id=$1 AND created_at >= now()-interval '30 days' GROUP BY event ORDER BY event", [(req as any).user.org_id]); return { events: r.rows }; }
    catch { return reply.code(503).send({ error: 'Service unavailable' }); }
  });
}
