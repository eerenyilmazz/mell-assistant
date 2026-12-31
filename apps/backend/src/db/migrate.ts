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

export interface SchemaStatus {
  /** Applied versions this build knows. */
  readonly applied: readonly string[];
  /** Versions this build has that the database has not applied yet. */
  readonly pending: readonly string[];
  /** Applied versions this build does not know: the database is newer than the app. */
  readonly unknown: readonly string[];
}

type Queryable = Pick<Client, 'query'>;

/** Compares the database with this build's migrations; reads only. */
export async function schemaStatus(db: Queryable, dir: string): Promise<SchemaStatus> {
  const known = versions(dir);
  const exists = await db.query<{ t: string | null }>(
    "SELECT to_regclass('schema_migrations')::text AS t",
  );
  const done =
    exists.rows[0]?.t == null
      ? []
      : (await db.query<{ version: string }>('SELECT version FROM schema_migrations')).rows.map(
          (r) => r.version,
        );
  const doneSet = new Set(done);
  const knownSet = new Set(known);
  return {
    applied: known.filter((v) => doneSet.has(v)),
    pending: known.filter((v) => !doneSet.has(v)),
    unknown: done.filter((v) => !knownSet.has(v)).sort(),
  };
}

/** Why the app must not start against this schema, or null (ADR 0027: downgrade protection). */
export function startupProblem(status: SchemaStatus): string | null {
  if (status.unknown.length > 0) {
    return `The database schema is newer than this Mell (${status.unknown.join(', ')}). Install the release that matches it, or restore the pre-update snapshot.`;
  }
  if (status.pending.length > 0) {
    return `The database needs migrations ${status.pending.join(', ')}. Take a backup snapshot, then run: node dist/db/cli.js up`;
  }
  return null;
}

/**
 * Update check (ADR 0027): applies every pending migration in one transaction and rolls it back,
 * so a release's migrations are known to apply to this database before anything changes.
 */
export async function trialMigrate(client: Client, dir: string): Promise<string[]> {
  await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
  try {
    const status = await schemaStatus(client, dir);
    if (status.unknown.length > 0) {
      throw new Error(`schema is newer than this release: ${status.unknown.join(', ')}`);
    }
    await client.query('BEGIN');
    try {
      await ensureTable(client);
      for (const version of status.pending) {
        await client.query(readFileSync(join(dir, `${version}.up.sql`), 'utf8'));
      }
    } finally {
      await client.query('ROLLBACK');
    }
    return [...status.pending];
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
  }
}
