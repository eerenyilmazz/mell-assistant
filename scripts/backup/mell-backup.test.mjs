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

test('retention groups by host and tags, and the newest snapshot is read from the flat list', () => {
  // The staging directory changes every run: grouping by path would never prune (found in P2-08).
  assert.match(script, /forget --host mell --tag mell --group-by host,tags/);
  assert.match(script, /tail -n1/);
  assert.doesNotMatch(script, /snapshots[^\n]*--latest/);
});

test('the restore test uses a loopback scratch database and fails on a count mismatch', () => {
  assert.match(script, /-p 127\.0\.0\.1::5432/);
  assert.match(script, /row counts differ from the backup/);
  assert.match(script, /DROP DATABASE IF EXISTS/);
});
