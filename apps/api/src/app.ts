import Fastify, { type FastifyError } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { Pool } from 'pg';
import { parseEnv } from '@axiom/shared';

export function buildApp(opts: { pool?: Pool } = {}) {
  const env = parseEnv();
  const pool = opts.pool ?? new Pool({ connectionString: env.DATABASE_URL });
  const app = Fastify({ logger: true });

  app.register(cors, { origin: env.WEB_ORIGIN });
  app.register(helmet);
  app.register(rateLimit, { max: 100, timeWindow: '1 minute' });
  app.decorate('auth', async () => {});

  app.get('/health', async (_req, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok', db: 'up' };
    } catch {
      return reply.code(503).send({ status: 'error', db: 'down' });
    }
  });

  app.setErrorHandler((error: FastifyError, _req, reply) => {
    app.log.error(error);
    reply.code(error.statusCode ?? 500).send({ error: 'Internal Server Error' });
  });

  app.addHook('onClose', async () => {
    if (!opts.pool) await pool.end();
  });

  return app;
}
