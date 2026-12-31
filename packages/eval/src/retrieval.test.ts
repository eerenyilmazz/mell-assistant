import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  cosine,
  hybrid,
  recall,
  vectorRetriever,
  type Fact,
  type RetrievalCase,
} from './retrieval.js';

const file = (name: string): string =>
  fileURLToPath(new URL(`../../../eval/retrieval/${name}`, import.meta.url));
const jsonl = <T>(name: string): T[] =>
  readFileSync(file(name), 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => JSON.parse(l) as T);

test('the retrieval set is valid: every query names facts that exist', () => {
  const facts = jsonl<Fact>('facts.jsonl');
  const cases = jsonl<RetrievalCase>('cases.jsonl');
  const ids = new Set(facts.map((f) => f.id));
  assert.equal(ids.size, facts.length);
  assert.ok(cases.length >= 100);
  for (const c of cases) for (const r of c.relevant) assert.ok(ids.has(r), `${c.id} -> ${r}`);
});

test('vector ranking, RRF fusion and recall@5', async () => {
  const facts = [
    { id: 'a', content: 'x' },
    { id: 'b', content: 'y' },
  ];
  // A toy embedder: 'x' and 'q-x' point the same way.
  const embed = (texts: readonly string[]) =>
    Promise.resolve(texts.map((t) => (t.endsWith('x') ? [1, 0] : [0, 1])));
  const v = await vectorRetriever(facts, embed);
  assert.deepEqual(await v('q-x'), ['a', 'b']);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  const text = () => Promise.resolve(['b']);
  assert.deepEqual(
    (await hybrid([text, v])('q-x'))[0],
    'b',
    'b: ranks 1 and 2 beats a: rank 1 only',
  );
  const r = await recall([{ id: 'c', query: 'q-x', relevant: ['a'] }], v, 1);
  assert.deepEqual(r, { recallAt5: 1, mrr: 1, misses: [] });
});
