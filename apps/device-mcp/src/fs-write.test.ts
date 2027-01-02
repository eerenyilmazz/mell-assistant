import assert from 'node:assert/strict';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { MAX_WRITE_BYTES, resolveWrite, writeApproved } from './fs-write.js';
import { buildServer } from './server.js';

async function folders(t: TestContext) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'mell-write-')));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, 'root');
  const outside = join(base, 'outside');
  await mkdir(join(root, 'sub'), { recursive: true });
  await mkdir(outside);
  return { root, outside, roots: [root] };
}

const approve = async (roots: string[], path: string, content: string) => ({
  ...(await resolveWrite(roots, path, content)),
});

test('creates a file, replaces its text and keeps its mode; nothing else is left behind', async (t) => {
  const { root, roots } = await folders(t);
  const path = 'sub/note.md';
  const created = await approve(roots, path, 'bir\niki\nüç\n');
  assert.equal(created.change, 'create');
  assert.deepEqual(await readdir(join(root, 'sub')), [], 'resolving writes nothing');
  await writeApproved(roots, path, 'bir\niki\nüç\n', created);
  assert.equal(await readFile(join(root, path), 'utf8'), 'bir\niki\nüç\n');

  await chmod(join(root, path), 0o640);
  const replaced = await approve(roots, path, 'bir\n2\nüç\n');
  assert.deepEqual(
    [replaced.change, replaced.removed, replaced.removedLines],
    ['replace', 'iki', 1],
  );
  await writeApproved(roots, path, 'bir\n2\nüç\n', replaced);
  assert.equal(await readFile(join(root, path), 'utf8'), 'bir\n2\nüç\n');
  assert.equal((await stat(join(root, path))).mode & 0o777, 0o640);
  assert.deepEqual(await readdir(join(root, 'sub')), ['note.md']);
});

test('SEC-04: a target that changed after the approval is not written', async (t) => {
  const { root, roots } = await folders(t);
  const file = join(root, 'a.txt');
  const create = await approve(roots, 'a.txt', 'new');
  await writeFile(file, 'appeared meanwhile');
  await assert.rejects(writeApproved(roots, 'a.txt', 'new', create), /changed since/);
  const replace = await approve(roots, 'a.txt', 'new');
  await writeFile(file, 'edited meanwhile!!');
  await assert.rejects(writeApproved(roots, 'a.txt', 'new', replace), /changed since/);
  const again = await approve(roots, 'a.txt', 'new');
  await rm(file);
  await assert.rejects(writeApproved(roots, 'a.txt', 'new', again), /changed since/);
  await assert.rejects(writeApproved(roots, 'a.txt', 'other', create), /changed since/);
  assert.deepEqual(await readdir(root), ['sub'], 'no file and no temporary file');
});

test('paths outside, links, hidden names and folders are refused', async (t) => {
  const { root, outside, roots } = await folders(t);
  await writeFile(join(outside, 'x.txt'), 'x');
  await symlink(outside, join(root, 'out'));
  await symlink(join(outside, 'x.txt'), join(root, 'link.txt'));
  await mkdir(join(root, '.git', 'hooks'), { recursive: true });
  for (const path of [
    '../outside/x.txt',
    join(outside, 'x.txt'),
    'out/new.txt',
    'link.txt',
    '.bashrc',
    '.git/hooks/pre-commit',
    'sub',
    'sub/',
    '.',
    '..',
    'missing/new.txt',
    'a\0.txt',
    'note\u202Etxt.md',
  ]) {
    await assert.rejects(resolveWrite(roots, path, 'x'), Error, path);
  }
  await assert.rejects(resolveWrite([], 'a.txt', 'x'), 'no folder allowed');
  assert.deepEqual(await readdir(outside), ['x.txt']);
});

test('a hidden folder above the root is the user’s own choice', async (t) => {
  const { root } = await folders(t);
  const hidden = join(root, '.work');
  await mkdir(hidden);
  assert.equal((await resolveWrite([hidden], 'a.txt', 'x')).change, 'create');
});

test('only text up to the bound, on both sides', async (t) => {
  const { root, roots } = await folders(t);
  await assert.rejects(resolveWrite(roots, 'a.txt', 'ü'.repeat(MAX_WRITE_BYTES / 2 + 1)), /64 KiB/);
  await assert.rejects(resolveWrite(roots, 'a.txt', 'a\0b'), /text/);
  await writeFile(join(root, 'long.txt'), 'y'.repeat(5_000));
  assert.match(
    (await resolveWrite(roots, 'long.txt', 'x')).removed,
    /\[cut here; there is more\]$/,
  );
  await writeFile(join(root, 'photo.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0x00]));
  await assert.rejects(resolveWrite(roots, 'photo.jpg', 'x'), /text files/);
  await writeFile(join(root, 'big.txt'), 'x'.repeat(MAX_WRITE_BYTES + 1));
  await assert.rejects(resolveWrite(roots, 'big.txt', 'x'), /larger/);
});

test('the tool writes only with the approved target in the request metadata', async (t) => {
  const { root, roots } = await folders(t);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildServer(roots).connect(a);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(b);
  t.after(() => client.close());
  const call = (meta?: Record<string, unknown>, extra: object = {}) =>
    client.callTool({
      name: 'filesystem.write',
      arguments: { path: 'a.txt', content: 'x', ...extra },
      ...(meta === undefined ? {} : { _meta: meta }),
    });
  assert.equal((await call()).isError, true, 'no approval');
  // The model writes the arguments; it cannot approve itself there.
  assert.equal((await call(undefined, { 'mell/approved': {}, _meta: {} })).isError, true);
  assert.equal((await call({ 'mell/approved': {} })).isError, true, 'an empty approval');
  assert.deepEqual(await readdir(root), ['sub']);

  const target = (await call({ 'mell/target': true })).structuredContent;
  assert.deepEqual(await readdir(root), ['sub'], 'asking for the target writes nothing');
  const done = await call({ 'mell/approved': target });
  assert.deepEqual(
    done.structuredContent,
    { written: 'create', bytes: 1 },
    'no path in the result',
  );
  assert.equal(await readFile(join(root, 'a.txt'), 'utf8'), 'x');
});
