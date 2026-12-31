import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../common/api-error.js';
import { UpdatePreflight } from './application/update-preflight.js';
import { parseEnvFile } from './infrastructure/shell-snapshot.js';

const live = new AbortController().signal;
const notReady = (detail: RegExp) => (e: unknown) =>
  e instanceof ApiError && e.code === 'NOT_READY' && detail.test(e.detail ?? '');

test('ADR 0027: without backups set up, no update starts', async () => {
  await assert.rejects(
    new UpdatePreflight(undefined).preflight(() => 0, live),
    notReady(/Backups are not set up/),
  );
});

test('a running turn delays the snapshot; one that does not end refuses the update', async () => {
  const order: string[] = [];
  let running = 1;
  const p = new UpdatePreflight(
    () => {
      order.push('snapshot');
      return Promise.resolve();
    },
    { waitMs: 1000, pollMs: 10 },
  );
  setTimeout(() => {
    order.push('turn ended');
    running = 0;
  }, 40);
  const done = await p.preflight(() => running, live);
  assert.deepEqual(order, ['turn ended', 'snapshot'], 'never during an active turn');
  assert.ok(done.snapshotAt);

  const stuck = new UpdatePreflight(() => Promise.resolve(), { waitMs: 30, pollMs: 10 });
  await assert.rejects(
    stuck.preflight(() => 1, live),
    notReady(/still running/),
  );
});

test('a failed snapshot refuses the update', async () => {
  const p = new UpdatePreflight(() => Promise.reject(new Error('restic: repository locked')));
  await assert.rejects(
    p.preflight(() => 0, live),
    notReady(/snapshot failed/),
  );
});

test('the backup env file gives plain values, never expanded', () => {
  assert.deepEqual(
    parseEnvFile('# c\nMELL_BACKUP_REPO=/mnt/backup/mell\nX=$(rm -rf ~)\n\nlower=no\n'),
    {
      MELL_BACKUP_REPO: '/mnt/backup/mell',
      X: '$(rm -rf ~)',
    },
  );
});
