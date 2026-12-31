import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  type App,
  type Launcher,
  checkUrl,
  parseDesktopEntry,
  editDistance,
  resolveApp,
} from './apps.js';
import { buildServer } from './server.js';

const entry = (fields: Record<string, string>) =>
  [
    '[Desktop Entry]',
    ...Object.entries(fields).map(([k, v]) => `${k}=${v}`),
    '',
    '[Desktop Action new]',
    'Name=Ignored',
  ].join('\n');

const app = (id: string, name: string, keywords: string[] = []): App => ({
  id,
  name,
  keywords,
  path: `/x/${id}`,
});

test('desktop entries: applications only, hidden ones skipped, Turkish names preferred', () => {
  const idea = parseDesktopEntry(
    'jetbrains-idea.desktop',
    '/a/jetbrains-idea.desktop',
    entry({ Type: 'Application', Name: 'IntelliJ IDEA Ultimate', Keywords: 'java;ide;' }),
  );
  assert.ok(idea);
  assert.equal(idea.name, 'IntelliJ IDEA Ultimate');
  assert.deepEqual(idea.keywords, ['java', 'ide', 'IntelliJ IDEA Ultimate']);
  assert.equal(
    parseDesktopEntry('x', 'x', entry({ Type: 'Application', Name: 'X', NoDisplay: 'true' })),
    undefined,
  );
  assert.equal(parseDesktopEntry('x', 'x', entry({ Type: 'Link', Name: 'X' })), undefined);
  const tr = parseDesktopEntry(
    'k.desktop',
    'k',
    entry({ Type: 'Application', Name: 'Calendar', 'Name[tr]': 'Takvim' }),
  );
  assert.equal(tr?.name, 'Takvim');
});

test('app names resolve loosely; ties are not guessed', () => {
  const apps = [
    app('jetbrains-idea.desktop', 'IntelliJ IDEA Ultimate', ['java']),
    app('firefox.desktop', 'Firefox', ['browser', 'web']),
    app('code.desktop', 'Visual Studio Code', ['vscode', 'editor']),
    app('org.kde.kate.desktop', 'Kate', ['editor']),
  ];
  const name = (q: string) => {
    const r = resolveApp(apps, q);
    return r.kind === 'found' ? r.app.id : r.kind;
  };
  assert.equal(name('IntelliJ'), 'jetbrains-idea.desktop');
  assert.equal(name('intellij'), 'jetbrains-idea.desktop');
  assert.equal(name('FİREFOX'), 'firefox.desktop');
  assert.equal(name('vscode'), 'code.desktop');
  assert.equal(name('Visual Studio Code'), 'code.desktop');
  assert.equal(name('editor'), 'ambiguous');
  assert.equal(name('spotify'), 'none');
});

test('S10: misspelled and inflected names still resolve; unrelated words do not', () => {
  const apps = [
    app('jetbrains-idea.desktop', 'IntelliJ IDEA Ultimate', ['intellij', 'java']),
    app('firefox.desktop', 'Firefox', ['browser', 'web']),
    app('code.desktop', 'Visual Studio Code', ['vscode', 'editor']),
    app('org.kde.kate.desktop', 'Kate', ['editor']),
  ];
  const name = (q: string) => {
    const r = resolveApp(apps, q);
    return r.kind === 'found' ? r.app.id : r.kind;
  };
  assert.equal(name("Firefox'ta"), 'firefox.desktop');
  assert.equal(name("Firefox'da"), 'firefox.desktop', 'the S10 spelling');
  assert.equal(name('firefoks'), 'firefox.desktop');
  assert.equal(name('intelij'), 'jetbrains-idea.desktop');
  assert.equal(name("IntelliJ'de"), 'jetbrains-idea.desktop');
  assert.equal(name('vscod'), 'code.desktop');
  assert.equal(
    name('Videos de Kodaj'),
    'none',
    'a real recognition miss is not forced onto an app',
  );
  assert.equal(name('kte'), 'none', 'three letters are too short to correct');
  assert.equal(name('spotfy'), 'none');
});

test('edit distance counts a swap as one step', () => {
  assert.equal(editDistance('firefox', 'firefox'), 0);
  assert.equal(editDistance('firefxo', 'firefox'), 1);
  assert.equal(editDistance('intelij', 'intellij'), 1);
  assert.equal(editDistance('kate', 'code'), 3);
});

test('only plain http and https links open', () => {
  assert.equal(checkUrl('https://www.youtube.com/watch?v=abc').host, 'www.youtube.com');
  assert.throws(() => checkUrl('javascript:alert(1)'), /http/);
  assert.throws(() => checkUrl('file:///etc/passwd'), /http/);
  assert.throws(() => checkUrl('https://user:pw@example.com'), /credentials/);
  assert.throws(() => checkUrl(`https://example.com/${'a'.repeat(2000)}`), /long/);
});

test('the pack tools: launch with a project inside the roots, links checked, nothing else runs', async () => {
  const base = await mkdtemp(join(tmpdir(), 'mell-apps-'));
  const dirs = join(base, 'applications');
  const projects = join(base, 'projects');
  await mkdir(dirs);
  await mkdir(join(projects, 'mell'), { recursive: true });
  await writeFile(
    join(dirs, 'jetbrains-idea.desktop'),
    entry({ Type: 'Application', Name: 'IntelliJ IDEA' }),
  );
  const calls: string[] = [];
  const launcher: Launcher = {
    launch: (a, files) => {
      calls.push(`launch ${a.id} ${files.join(' ')}`.trim());
      return Promise.resolve();
    },
    openUrl: (u) => {
      calls.push(`url ${u}`);
      return Promise.resolve();
    },
  };
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildServer([projects], { launcher, appDirs: [dirs] }).connect(a);
  const client = new Client({ name: 't', version: '0' });
  await client.connect(b);
  const call = (name: string, args: Record<string, unknown>) =>
    client.callTool({ name, arguments: args });

  const listed = await call('apps.list', {});
  assert.match(JSON.stringify(listed.structuredContent), /IntelliJ IDEA/);
  const ok = await call('apps.launch', { app: 'intellij', path: join(projects, 'mell') });
  assert.equal(ok.isError, undefined);
  const outside = await call('apps.launch', { app: 'intellij', path: tmpdir() });
  assert.equal(outside.isError, true, 'a folder outside the roots is refused');
  const unknown = await call('apps.launch', { app: 'spotify' });
  assert.equal(unknown.isError, true);
  const bad = await call('urls.open', { url: 'javascript:alert(1)' });
  assert.equal(bad.isError, true);
  await call('urls.open', { url: 'https://example.com/a' });
  assert.deepEqual(calls, [
    `launch jetbrains-idea.desktop ${join(projects, 'mell')}`,
    'url https://example.com/a',
  ]);
  await client.close();
});
