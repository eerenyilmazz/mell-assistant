import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  LIMITS,
  OutsideRootsError,
  listDir,
  mapFolderName,
  normalizePattern,
  readFileCapped,
} from './fs-tools.js';
import { buildServer } from './server.js';

let base = '';
let root = '';
let outside = '';
let escapePath = '';

before(async () => {
  base = await mkdtemp(join(tmpdir(), 'mell-mcp-'));
  root = join(base, 'root');
  outside = join(base, 'outside');
  await mkdir(join(root, 'docs', 'deep', 'deeper', 'deepest'), { recursive: true });
  await mkdir(outside);
  await writeFile(join(root, 'notes.txt'), 'merhaba');
  await writeFile(join(root, 'a.pdf'), 'pdf');
  await writeFile(join(root, 'big.txt'), 'x'.repeat(LIMITS.maxReadBytes + 10));
  await writeFile(join(outside, 'secret.txt'), 'CANARY-outside');
  for (let i = 0; i < LIMITS.maxEntries + 5; i += 1) {
    await writeFile(join(root, 'docs', `f${String(i)}.txt`), '');
  }
  try {
    await symlink(join(outside, 'secret.txt'), join(root, 'escape.txt'));
    escapePath = 'escape.txt';
  } catch {
    // File symlinks need a privilege on Windows; a directory junction does not.
    try {
      await symlink(outside, join(root, 'escape-dir'), 'junction');
      escapePath = 'escape-dir/secret.txt';
    } catch {
      /* neither is possible here */
    }
  }
});

after(async () => {
  await rm(base, { recursive: true, force: true });
});

async function connect(): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildServer([root]).connect(a);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(b);
  return client;
}

const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const r = await client.callTool({ name, arguments: args });
  return { error: r.isError === true, data: r.structuredContent as Record<string, unknown>, r };
};

test('the server exposes the core tools and the packs; only launchers, media keys and the file write change anything', async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'apps.launch',
    'apps.list',
    'filesystem.list',
    'filesystem.read',
    'filesystem.write',
    'media.control',
    'media.spotify',
    'media.youtube',
    'system.status',
    'urls.open',
  ]);
  const writers = tools.filter((t) => t.annotations?.readOnlyHint !== true).map((t) => t.name);
  // None deletes files; the backend's pack policies class these as Launch, Control or Write.
  assert.deepEqual(writers.sort(), [
    'apps.launch',
    'filesystem.write',
    'media.control',
    'media.spotify',
    'media.youtube',
    'urls.open',
  ]);
  // Replacing a file loses its old text, so the write says so.
  assert.deepEqual(
    tools.filter((t) => t.annotations?.destructiveHint === true).map((t) => t.name),
    ['filesystem.write'],
  );
  await client.close();
});

test('read and list inside the root; pattern filters names', async () => {
  const client = await connect();
  const read = await call(client, 'filesystem.read', { path: 'notes.txt' });
  assert.equal(read.data['content'], 'merhaba');
  assert.equal(read.data['truncated'], false);
  const pdfs = await call(client, 'filesystem.list', { path: '.', pattern: '*.pdf' });
  assert.deepEqual(pdfs.data['entries'], [{ path: 'a.pdf', type: 'file' }]);
  await client.close();
});

test('SEC-07: oversized reads and listings are capped and marked', async () => {
  const client = await connect();
  const big = await call(client, 'filesystem.read', { path: 'big.txt' });
  assert.equal(big.data['truncated'], true);
  assert.equal(big.data['bytesRead'], LIMITS.maxReadBytes);
  const many = await call(client, 'filesystem.list', { path: 'docs' });
  assert.equal(many.data['truncated'], true);
  assert.equal((many.data['entries'] as unknown[]).length, LIMITS.maxEntries);
  const deep = await call(client, 'filesystem.list', { path: 'docs', depth: 9 });
  assert.equal(deep.error, true, 'depth above the limit is rejected by the schema');
  await client.close();
});

test('paths outside the roots are refused without leaking content', async () => {
  const client = await connect();
  for (const path of ['../outside/secret.txt', join(outside, 'secret.txt'), '/etc/passwd']) {
    const r = await call(client, 'filesystem.read', { path });
    assert.equal(r.error, true, path);
    assert.doesNotMatch(JSON.stringify(r.r), /CANARY-outside/);
  }
  await client.close();
});

test('a symlink inside the root that points outside is refused', async (t) => {
  if (escapePath === '') {
    t.skip('symlinks need a privilege on this system');
    return;
  }
  const client = await connect();
  const r = await call(client, 'filesystem.read', { path: escapePath });
  assert.equal(r.error, true);
  assert.doesNotMatch(JSON.stringify(r.r), /CANARY-outside/);
  await client.close();
});

test('system.status returns numbers only', async () => {
  const client = await connect();
  const s = await call(client, 'system.status');
  assert.equal(typeof s.data['cores'], 'number');
  assert.equal(typeof s.data['memoryTotalBytes'], 'number');
  await client.close();
});

test('the built server speaks MCP over stdio (no port)', async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('./main.js', import.meta.url))],
    env: { MELL_FS_ROOTS: root },
    stderr: 'ignore',
  });
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(transport);
  const read = await call(client, 'filesystem.read', { path: 'notes.txt' });
  assert.equal(read.data['content'], 'merhaba');
  await client.close();
});

test('S1 finding: Turkish and literal folder names map to the configured root', () => {
  const roots = [join('/home', 'u', 'Downloads'), join('/home', 'u', 'Documents')];
  const downloads = roots[0] ?? '';
  for (const p of ['/Indirilenler', 'İndirilenler', 'indirilenlerim', '~/Downloads', 'Downloads']) {
    assert.equal(mapFolderName(roots, p), downloads, p);
  }
  assert.equal(mapFolderName(roots, 'belgelerim/notes.md'), join(roots[1] ?? '', 'notes.md'));
  assert.equal(mapFolderName(roots, '/etc/passwd'), '/etc/passwd', 'other paths unchanged');
  assert.equal(mapFolderName(roots, 'Masaüstü'), 'Masaüstü', 'no Desktop root configured');
});

test('a folder alias cannot be used to escape the roots', async () => {
  const base = await mkdtemp(join(tmpdir(), 'mell-alias-'));
  const downloads = join(base, 'Downloads');
  await mkdir(downloads);
  await writeFile(join(base, 'secret.txt'), 'CANARY-alias');
  await writeFile(join(downloads, 'a.pdf'), 'pdf');
  const listed = await listDir([downloads], '/İndirilenler', 1);
  assert.deepEqual(
    listed.entries.map((e) => e.path),
    ['a.pdf'],
  );
  await assert.rejects(
    readFileCapped([downloads], 'İndirilenler/../secret.txt'),
    OutsideRootsError,
  );
});

test('S1 finding: extension-only and regex-like patterns mean the glob', () => {
  for (const [given, glob] of [
    ['.pdf', '*.pdf'],
    ['pdf', '*.pdf'],
    ['\.txt$', '*.txt'],
    ['^\.md$', '*.md'],
    ['*.pdf', '*.pdf'],
    ['rapor*', 'rapor*'],
  ]) {
    assert.equal(normalizePattern(given ?? ''), glob, given);
  }
});
