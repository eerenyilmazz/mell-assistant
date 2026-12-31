import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Launcher } from './apps.js';
import { type MediaAction, spotifyLink, youtubeLink } from './media.js';
import { buildServer } from './server.js';

test('YouTube: real YouTube links open as they are; anything else becomes a search', () => {
  assert.equal(
    youtubeLink('https://www.youtube.com/watch?v=abc'),
    'https://www.youtube.com/watch?v=abc',
  );
  assert.equal(youtubeLink('https://youtu.be/abc'), 'https://youtu.be/abc');
  for (const sneaky of [
    'https://youtube.com.evil.example/watch?v=abc',
    'http://www.youtube.com/watch?v=abc',
    'https://user:pw@www.youtube.com/',
    'javascript:alert(1)',
  ]) {
    assert.ok(
      youtubeLink(sneaky).startsWith('https://www.youtube.com/results?search_query='),
      sneaky,
    );
  }
  assert.equal(
    youtubeLink('Barış Manço Dağlar Dağlar'),
    'https://www.youtube.com/results?search_query=Bar%C4%B1%C5%9F%20Man%C3%A7o%20Da%C4%9Flar%20Da%C4%9Flar',
  );
});

test('Spotify: the app link when Spotify is installed, else the web player', () => {
  assert.equal(spotifyLink('Duman', true), 'spotify:search:Duman');
  assert.equal(
    spotifyLink('Duman Bu Akşam', false),
    'https://open.spotify.com/search/Duman%20Bu%20Ak%C5%9Fam',
  );
});

test('the media pack tools: Spotify, YouTube and media keys, nothing else runs', async () => {
  const base = await mkdtemp(join(tmpdir(), 'mell-media-'));
  const dirs = join(base, 'applications');
  await mkdir(dirs);
  const calls: string[] = [];
  const launcher: Launcher = {
    launch: () => Promise.reject(new Error('not used')),
    openUrl: (u) => {
      calls.push(u);
      return Promise.resolve();
    },
  };
  const actions: MediaAction[] = [];
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildServer([base], {
    launcher,
    appDirs: [dirs],
    media: {
      control: (x) => {
        actions.push(x);
        return Promise.resolve();
      },
    },
  }).connect(a);
  const client = new Client({ name: 't', version: '0' });
  await client.connect(b);
  const call = (name: string, args: Record<string, unknown>) =>
    client.callTool({ name, arguments: args });

  await call('media.spotify', { query: 'Duman' });
  await writeFile(
    join(dirs, 'spotify.desktop'),
    '[Desktop Entry]\nType=Application\nName=Spotify\nExec=spotify %U\n',
  );
  await call('media.spotify', { query: 'Duman' });
  await call('media.youtube', { query: 'https://youtu.be/abc' });
  await call('media.control', { action: 'toggle' });
  const bad = await call('media.control', { action: 'rm -rf' });
  assert.equal(bad.isError, true, 'only the fixed actions are accepted');
  assert.deepEqual(calls, [
    'https://open.spotify.com/search/Duman',
    'spotify:search:Duman',
    'https://youtu.be/abc',
  ]);
  assert.deepEqual(actions, ['toggle']);
  await client.close();
  await rm(base, { recursive: true, force: true });
});
