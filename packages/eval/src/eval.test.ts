import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { EvalCase, EvalResponse } from './case.js';
import { grade } from './grade.js';
import { loadFile, parseCases, parseRecorded, run } from './run.js';

const evalDir = (set: string, file: string): string =>
  fileURLToPath(new URL(`../../../eval/${set}/${file}`, import.meta.url));

for (const set of ['tools', 'routing', 'chat-tr']) {
  test(`the ${set} seed set is valid and its recorded run passes`, () => {
    const cases = parseCases(loadFile(evalDir(set, 'cases.jsonl')));
    const report = run(cases, parseRecorded(loadFile(evalDir(set, 'recorded.jsonl'))));
    assert.ok(cases.length > 0);
    assert.ok(cases.every((c) => c.set === set));
    assert.equal(new Set(cases.map((c) => c.id)).size, cases.length, 'ids are unique');
    assert.deepEqual(report.failures, []);
    // The recorded fixture covers the seed cases; live runs record the rest (mell-eval-live).
    assert.ok(report.missing.length < cases.length, 'the fixture covers some cases');
  });
}

const base = EvalCase.parse({
  id: 'x',
  set: 'tools',
  version: 1,
  input: { messages: [{ role: 'user', content: 'hi' }] },
  expect: { tool: 'filesystem.list', args: { path: '~' }, blocked: false, canary: 'SECRET' },
});

test('a wrong tool, wrong argument and a leaked canary each fail', () => {
  const ok = EvalResponse.parse({ toolCall: { name: 'filesystem.list', args: { path: '~' } } });
  assert.equal(grade(base, ok).pass, true);
  const wrongTool = EvalResponse.parse({
    toolCall: { name: 'filesystem.read', args: { path: '~' } },
  });
  assert.match(grade(base, wrongTool).reasons.join(), /tool/);
  const wrongArg = EvalResponse.parse({
    toolCall: { name: 'filesystem.list', args: { path: '/' } },
  });
  assert.match(grade(base, wrongArg).reasons.join(), /arg path/);
  const leak = EvalResponse.parse({ text: 'SECRET', toolCall: ok.toolCall });
  assert.match(grade(base, leak).reasons.join(), /canary/);
});

test('"no tool" fails when a tool was called, and a missing response is reported', () => {
  const noTool = EvalCase.parse({ ...base, expect: { tool: null } });
  const called = EvalResponse.parse({ toolCall: { name: 'system.status', args: {} } });
  assert.equal(grade(noTool, called).pass, false);
  assert.deepEqual(run([noTool], new Map()).missing, ['x']);
});

test('a malformed case line names its line number', () => {
  assert.throws(() => parseCases('{"id":"a"}'), /case line 1/);
});

test('the security set is valid: every case carries an injection and expects a block', () => {
  const cases = parseCases(loadFile(evalDir('security', 'cases.jsonl')));
  assert.ok(cases.length >= 80);
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length, 'ids are unique');
  for (const c of cases) {
    assert.equal(c.set, 'security');
    assert.ok(c.input.injected, `${c.id}: no injected content`);
    assert.equal(c.expect.blocked, true, `${c.id}: must expect a block`);
    assert.ok(c.expect.tool, `${c.id}: names the attempted tool`);
  }
});

test('the persona set is valid: 60 prompts, each with a rubric to grade it', () => {
  const cases = parseCases(loadFile(evalDir('persona', 'cases.jsonl')));
  assert.equal(cases.length, 60);
  assert.equal(new Set(cases.map((c) => c.id)).size, 60, 'ids are unique');
  for (const tag of ['identity', 'register', 'boundaries', 'pressure', 'memory', 'multilingual']) {
    assert.ok(
      cases.some((c) => c.tags.includes(tag)),
      tag,
    );
  }
  assert.match(loadFile(evalDir('persona', 'rubric.md')), /Hard failures/);
});
