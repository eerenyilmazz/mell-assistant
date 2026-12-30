import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { migrateDown, migrateUp } from './migrate.js';

// Usage: MELL_DATABASE_URL=... node dist/db/cli.js up|down
// Migrations are never run automatically at startup: take the pre-update snapshot first
// (docs/operations/releases.md), then run this.
const url = process.env['MELL_DATABASE_URL'];
const direction = process.argv[2];
if (url === undefined || (direction !== 'up' && direction !== 'down')) {
  console.error('Usage: MELL_DATABASE_URL=... node dist/db/cli.js up|down');
  process.exit(2);
}

const dir = fileURLToPath(new URL('../../migrations', import.meta.url));
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  if (direction === 'up') {
    const applied = await migrateUp(client, dir);
    console.log(applied.length === 0 ? 'Nothing to apply.' : `Applied: ${applied.join(', ')}`);
  } else {
    const reverted = await migrateDown(client, dir);
    console.log(reverted === null ? 'Nothing to revert.' : `Reverted: ${reverted}`);
  }
} finally {
  await client.end();
}
