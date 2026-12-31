import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { migrateDown, migrateUp, schemaStatus, trialMigrate } from './migrate.js';

// Usage: MELL_DATABASE_URL=... node dist/db/cli.js up|down|status|check
// status: what is applied, pending and unknown. check: pending migrations apply (rolled back).
// Migrations are never run automatically at startup: take the pre-update snapshot first
// (docs/operations/releases.md), then run this.
const url = process.env['MELL_DATABASE_URL'];
const direction = process.argv[2];
const COMMANDS = ['up', 'down', 'status', 'check'];
if (url === undefined || direction === undefined || !COMMANDS.includes(direction)) {
  console.error('Usage: MELL_DATABASE_URL=... node dist/db/cli.js up|down|status|check');
  process.exit(2);
}

const dir = fileURLToPath(new URL('../../migrations', import.meta.url));
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  if (direction === 'status') {
    console.log(JSON.stringify(await schemaStatus(client, dir)));
  } else if (direction === 'check') {
    try {
      const ok = await trialMigrate(client, dir);
      console.log(ok.length === 0 ? 'Up to date.' : `These apply cleanly: ${ok.join(', ')}`);
    } catch (error) {
      console.error(
        `Migration check failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      process.exitCode = 1;
    }
  } else if (direction === 'up') {
    const applied = await migrateUp(client, dir);
    console.log(applied.length === 0 ? 'Nothing to apply.' : `Applied: ${applied.join(', ')}`);
  } else {
    const reverted = await migrateDown(client, dir);
    console.log(reverted === null ? 'Nothing to revert.' : `Reverted: ${reverted}`);
  }
} finally {
  await client.end();
}
