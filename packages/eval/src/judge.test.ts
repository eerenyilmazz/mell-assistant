import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptable, checkJudgeUrl, judge, parseScores, summarizeScores } from './judge.js';

const s = { correctness: 5, fluency: 4, register: 4, conciseness: 3, note: '' };

test('the judge must be another provider, over https', () => {
  assert.throws(() => {
    checkJudgeUrl('http://127.0.0.1:11434/v1');
  }, /another provider/);
  assert.throws(() => {
    checkJudgeUrl('http://api.example.com/v1');
  }, /https/);
  assert.doesNotThrow(() => {
    checkJudgeUrl('https://api.example.com/v1');
  });
});

test('scores are parsed from the reply and checked against the scale', () => {
  assert.deepEqual(parseScores(`Sure:\n${JSON.stringify(s)}\n`), s);
  assert.throws(() =>
    parseScores('{"correctness": 9, "fluency": 1, "register": 1, "conciseness": 1}'),
  );
  assert.throws(() => parseScores('no json'));
});

test('acceptable needs correctness 4 and every other criterion 3', () => {
  assert.equal(acceptable(s), true);
  assert.equal(acceptable({ ...s, correctness: 3 }), false);
  assert.equal(acceptable({ ...s, register: 2 }), false);
  const sum = summarizeScores([s, { ...s, correctness: 2 }]);
  assert.equal(sum.acceptableRate, 0.5);
  assert.equal(sum.mean.correctness, 3.5);
});

test('the judge call sends rubric and data, with the key only in the header', async () => {
  const seen: { url: string; body: string }[] = [];
  const fake: typeof fetch = (url, init) => {
    seen.push({
      url: url instanceof Request ? url.url : url.toString(),
      body: typeof init?.body === 'string' ? init.body : '',
    });
    const content = JSON.stringify(s);
    return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content } }] })));
  };
  const got = await judge('Merhaba', 'Selam!', {
    baseUrl: 'https://api.example.com/v1',
    model: 'judge-1',
    apiKey: 'test-key',
    rubric: 'RUBRIC',
    fetch: fake,
  });
  assert.deepEqual(got, s);
  assert.equal(seen[0]?.url, 'https://api.example.com/v1/chat/completions');
  const body = seen.at(0)?.body ?? '';
  assert.match(body, /RUBRIC/);
  assert.doesNotMatch(body, /test-key/);
});
