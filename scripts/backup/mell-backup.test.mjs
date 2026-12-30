import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const script = readFileSync(new URL('./mell-backup.sh', import.meta.url), 'utf8');

test('the script fails closed and keeps the password out of argv and env', () => {
  assert.match(script, /set -euo pipefail/);
  assert.match(script, /umask 077/);
  assert.match(script, /RESTIC_PASSWORD_FILE/);
  assert.doesNotMatch(script, /RESTIC_PASSWORD=|--password\b/);
});

test('retention matches the data lifecycle spec', () => {
  assert.match(script, /--keep-daily 7 --keep-weekly 4 --keep-monthly 3 --prune/);
  assert.match(script, /MELL_BACKUP_MAX_AGE_HOURS:-36/);
});
