import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const setup = read('./setup.sh');
const check = read('./check.sh');
const compose = read('../../infrastructure/docker-compose.yml');
const backup = read('../backup/mell-backup.sh');

const hasBash = spawnSync('bash', ['--version']).status === 0;

test('both scripts parse, and setup fails closed with private files', { skip: !hasBash }, () => {
  for (const f of ['setup.sh', 'check.sh']) {
    execFileSync('bash', [
      '-n',
      new URL(`./${f}`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'),
    ]);
  }
  assert.match(setup, /set -euo pipefail/);
  assert.match(setup, /umask 077/);
  assert.match(setup, /chmod 600 "\$ENV_FILE"/);
});

test('nothing from the internet is piped into a shell', () => {
  for (const s of [setup, check])
    assert.doesNotMatch(s, /(curl|wget)[^\n|]*\|\s*(sudo\s+)?(ba)?sh/);
});

test('every mutating setup step goes through run, so --dry-run changes nothing', () => {
  for (const cmd of [
    'apt-get install',
    'usermod',
    'compose" up',
    'ollama pull',
    'restic init',
    'systemctl --user enable',
  ]) {
    const lines = setup.split('\n').filter((l) => l.includes(cmd.replace('compose" up', ' up -d')));
    assert.ok(lines.length > 0, cmd);
    assert.ok(
      lines.every((l) => /\brun\b/.test(l)),
      `${cmd} is not wrapped in run`,
    );
  }
});

test('the check is read-only and covers loopback binding (SEC-08, SEC-09)', () => {
  assert.match(check, /ss -ltnH/);
  assert.match(check, /5432\|11434\|3000\|5173/);
  assert.doesNotMatch(
    check,
    /\b(apt-get|usermod|docker compose[^\n]*up|restic init|systemctl --user enable)\b/,
  );
});

test('the container names the backup script uses exist in compose (found in host prep)', () => {
  const names = [...compose.matchAll(/container_name: (\S+)/g)].map((m) => m[1]);
  for (const used of new Set(
    [...backup.matchAll(/docker exec -i (mell-[a-z]+)/g)].map((m) => m[1]),
  )) {
    assert.ok(names.includes(used), `${used} is not a compose container name`);
  }
});

test('under WSL with Docker Desktop, setup installs no Docker and never uses a Windows pnpm', () => {
  assert.match(setup, /grep -qi microsoft \/proc\/version/);
  assert.match(setup, /\[ "\$DOCKER_DESKTOP" = 1 \] \|\| PKGS\+=\(docker\.io docker-compose-v2\)/);
  assert.match(setup, /'' \| \/mnt\/\*\) run corepack enable pnpm/);
});

test('the host scripts are executable in git (systemd and the runbook call them directly)', () => {
  const modes = execFileSync('git', ['ls-files', '-s', 'scripts/host', 'scripts/backup'], {
    encoding: 'utf8',
  });
  for (const f of [
    'scripts/host/setup.sh',
    'scripts/host/check.sh',
    'scripts/backup/mell-backup.sh',
  ]) {
    const line = modes.split('\n').find((l) => l.endsWith(`\t${f}`));
    assert.ok(line?.startsWith('100755 '), `${f} is not executable in git`);
  }
});
