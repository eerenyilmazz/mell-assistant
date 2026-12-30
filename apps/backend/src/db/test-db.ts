import { fileURLToPath } from 'node:url';
import pg from 'pg';

/** CI provides MELL_TEST_DATABASE_URL (PostgreSQL 18); without it, database tests are skipped. */
export const testDbUrl = process.env['MELL_TEST_DATABASE_URL'];
export const migrationsDir = fileURLToPath(new URL('../../migrations', import.meta.url));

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
    await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
    await admin.end();
  }
}
