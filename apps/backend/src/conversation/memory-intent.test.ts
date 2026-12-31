import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMemoryIntent } from './domain/memory-intent.js';

test('remember: Turkish and English, the phrase leading or trailing', () => {
  const cases: [string, string][] = [
    [
      'Mell projesinde Postgres 16 kullanıyoruz, bunu hatırla.',
      'Mell projesinde Postgres 16 kullanıyoruz',
    ],
    [
      'Yeni projelerimde Java 21 kullanıyorum, bunu unutma',
      'Yeni projelerimde Java 21 kullanıyorum',
    ],
    ['Hatırla: kedimin adı Duman', 'kedimin adı Duman'],
    ['Remember that I prefer dark mode', 'I prefer dark mode'],
    ['My flat is on floor 3, remember this.', 'My flat is on floor 3'],
  ];
  for (const [message, content] of cases) {
    assert.deepEqual(parseMemoryIntent(message), { kind: 'remember', content }, message);
  }
});

test('forget: with or without a subject', () => {
  assert.deepEqual(parseMemoryIntent('Bu bilgiyi tamamen unut.'), { kind: 'forget', query: '' });
  assert.deepEqual(parseMemoryIntent('Postgres bilgisini tamamen unut'), {
    kind: 'forget',
    query: 'Postgres bilgisini',
  });
  assert.deepEqual(parseMemoryIntent('Forget about the dentist'), {
    kind: 'forget',
    query: 'the dentist',
  });
});

test('ordinary messages, questions and an empty instruction are not memory writes', () => {
  for (const message of [
    'Mell projesinde hangi Postgres sürümü var?',
    'Bunu hatırlıyor musun?',
    'I always forget my keys',
    'bunu hatırla',
    'Unutulmaz bir gündü',
  ]) {
    assert.equal(parseMemoryIntent(message), undefined, message);
  }
});
