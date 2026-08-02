#!/usr/bin/env node
/**
 * Axiom DB migration runner — dependency-light (only the `pg` package,
 * hoisted to the root node_modules by npm workspaces).
 *
 * Usage:
 *   DATABASE_URL=postgres://user:pass@host:5432/db npm run db:migrate
 *   npm run db:migrate                # falls back to DATABASE_URL in .env
 *
 * Behaviour:
 *   - Creates a `schema_migrations` table (filename, applied_at) if missing.
 *   - Applies db/migrations/*.sql in filename order; each file runs in its
 *     own transaction together with its schema_migrations record.
 *   - Idempotent: files already recorded in schema_migrations are skipped,
 *     so CI/deploys can call `npm run db:migrate` on every deploy.
 *
 * Managed Postgres note: Neon connection strings (sslmode=require) work
 * as-is — node-postgres parses the connection string.
 */
import { readFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import pg from 'pg';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(repoRoot, 'db', 'migrations');

// Load .env as a fallback for local runs (real env vars always win).
function loadDotEnv() {
  const file = path.join(repoRoot, '.env');
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

async function main() {
  loadDotEnv();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error(
      'DATABASE_URL is not set. Export it, or add it to .env (see .env.example), then run `npm run db:migrate`.'
    );
    process.exit(1);
  }

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())'
    );
    const { rows } = await client.query('SELECT filename FROM schema_migrations');
    const applied = new Set(rows.map((r) => r.filename));

    const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
    let appliedCount = 0;
    let skippedCount = 0;
    for (const file of files) {
      if (applied.has(file)) {
        console.log(`skip  ${file} (already applied)`);
        skippedCount += 1;
        continue;
      }
      const sql = await readFile(path.join(migrationsDir, file), 'utf8');
      console.log(`apply ${file}`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        appliedCount += 1;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
    console.log(
      `migrations complete: ${appliedCount} applied, ${skippedCount} skipped, ${files.length} migration file(s)`
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(`migration failed: ${err.message}`);
  process.exit(1);
});
