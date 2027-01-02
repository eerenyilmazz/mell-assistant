import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { browsersByProfile } from './domain/profile-browsers.js';
import { realPath } from './infrastructure/real-path.js';

const same = (p: string) => p;
const base = join('/h', 'browser');

test('each profile gets its own site list and Chromium directory; personal is as before', () => {
  const b = browsersByProfile({ MELL_BROWSER_SITES: 'wikipedia.org' }, base, same);
  assert.deepEqual(b.get('personal'), { sites: 'wikipedia.org', dir: join(base, 'personal') });
  assert.deepEqual(b.get('work'), { sites: '', dir: join(base, 'work') }, 'work opens nothing');

  const set = browsersByProfile(
    {
      MELL_BROWSER_SITES: 'github.com',
      MELL_BROWSER_SITES_WORK: 'github.com',
      MELL_BROWSER_PROFILE_DIR: '/h/p',
      MELL_BROWSER_PROFILE_DIR_WORK: '/h/w',
    },
    base,
    same,
  );
  assert.equal(set.get('work')?.sites, 'github.com', 'the same site in both is fine');
  assert.deepEqual([set.get('personal')?.dir, set.get('work')?.dir], ['/h/p', '/h/w']);
});

test('a shared or nested Chromium directory is refused: it would share signed-in sessions', () => {
  for (const env of [
    { MELL_BROWSER_PROFILE_DIR: '/h/x', MELL_BROWSER_PROFILE_DIR_WORK: '/h/x' },
    { MELL_BROWSER_PROFILE_DIR: base },
  ]) {
    assert.throws(() => browsersByProfile(env, base, same), /must not overlap/);
  }
});

test('a path that does not exist yet resolves through its parent, symlinks included', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mell-real-')));
  try {
    mkdirSync(join(dir, 'a'));
    symlinkSync(join(dir, 'a'), join(dir, 'link'));
    assert.equal(realPath(join(dir, 'link', 'new', 'x')), join(dir, 'a', 'new', 'x'));
  } finally {
    rmSync(dir, { recursive: true });
  }
});
