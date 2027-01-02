import { fileURLToPath } from 'node:url';
import pg from 'pg';

/** CI provides MELL_TEST_DATABASE_URL (PostgreSQL 18); without it, database tests are skipped. */
export const testDbUrl = process.env['MELL_TEST_DATABASE_URL'];
export const migrationsDir = fileURLToPath(new URL('../../migrations', import.meta.url));

const CLOSE_TIMEOUT_MS = 2_000;
const CLOSE_POLL_MS = 10;

/**
 * `pool.end()` returns before the server has closed every connection. Dropping the database then
 * terminates them, and the error reaches whatever test runs next, so wait for them first. A
 * connection a test left open still ends with the forced drop after the timeout.
 */
async function connectionsClosed(admin: pg.Client, name: string): Promise<void> {
  const end = Date.now() + CLOSE_TIMEOUT_MS;
  while (Date.now() < end) {
    const open = await admin.query('SELECT 1 FROM pg_stat_activity WHERE datname = $1', [name]);
    if (open.rowCount === 0) return;
    await new Promise((r) => setTimeout(r, CLOSE_POLL_MS));
  }
}

/** Runs `run` against a fresh scratch database and drops it afterwards. */
export async function withScratchDb(
  run: (client: pg.Client, connectionString: string) => Promise<void>,
): Promise<void> {
  const admin = new pg.Client({ connectionString: testDbUrl });
  await admin.connect();
  const name = `mell_test_${String(process.pid)}_${String(Date.now())}_${String(Math.floor(Math.random() * 1e6))}`;
  await admin.query(`CREATE DATABASE ${name}`);
  const target = new URL(testDbUrl ?? '');
  target.pathname = `/${name}`;
  const connectionString = target.toString();
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await run(client, connectionString);
  } finally {
    await client.end();
    await connectionsClosed(admin, name);
    await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
    await admin.end();
  }
}
