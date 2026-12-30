import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Client } from 'pg';

// Plain SQL migrations with real down scripts: NNNN_name.up.sql and NNNN_name.down.sql.
// Each runs in its own transaction; applied versions are recorded in schema_migrations.

const LOCK_KEY = 7_204_001; // advisory lock so two processes never migrate at once

function versions(dir: string): string[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.up.sql'))
    .map((f) => f.slice(0, -'.up.sql'.length))
    .sort();
}

async function ensureTable(client: Client): Promise<void> {
  await client.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
}

async function inTransaction(client: Client, sql: string, after: string, args: string[]) {
  await client.query('BEGIN');
  try {
    await client.query(sql);
    await client.query(after, args);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

/** Apply every pending migration in order; returns the versions applied. */
export async function migrateUp(client: Client, dir: string): Promise<string[]> {
  await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
  try {
    await ensureTable(client);
    const done = new Set(
      (await client.query<{ version: string }>('SELECT version FROM schema_migrations')).rows.map(
        (r) => r.version,
      ),
    );
    const applied: string[] = [];
    for (const version of versions(dir)) {
      if (done.has(version)) continue;
      const sql = readFileSync(join(dir, `${version}.up.sql`), 'utf8');
      await inTransaction(client, sql, 'INSERT INTO schema_migrations (version) VALUES ($1)', [
        version,
      ]);
      applied.push(version);
    }
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
  }
}

/** Revert the most recently applied migration; returns its version, or null if none. */
export async function migrateDown(client: Client, dir: string): Promise<string | null> {
  await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
  try {
    await ensureTable(client);
    const last = (
      await client.query<{ version: string }>(
        'SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1',
      )
    ).rows[0]?.version;
    if (last === undefined) return null;
    const sql = readFileSync(join(dir, `${last}.down.sql`), 'utf8');
    await inTransaction(client, sql, 'DELETE FROM schema_migrations WHERE version = $1', [last]);
    return last;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
  }
}
