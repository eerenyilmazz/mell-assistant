#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import {
  type Fact,
  type RetrievalCase,
  type Retriever,
  hybrid,
  ollamaEmbedder,
  recall,
  vectorRetriever,
} from './retrieval.js';

// Usage: mell-eval-retrieval <dir with facts.jsonl and cases.jsonl> --models "bge-m3 ..."
//          [--url http://127.0.0.1:11434] [--out docs/benchmarks]
// Full-text uses PostgreSQL's Turkish configuration through MELL_DATABASE_URL, with the same
// OR-of-stems query as the backend; without it only vector results are reported.
const args = process.argv.slice(2);
const dir = args[0];
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const models = (opt('models') ?? 'bge-m3').split(/\s+/).filter(Boolean);
const baseUrl = opt('url') ?? 'http://127.0.0.1:11434';
if (dir === undefined) {
  console.error('usage: mell-eval-retrieval <dir> --models "<names>" [--url] [--out]');
  process.exit(2);
}
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseUrl).hostname)) {
  console.error('--url must be a loopback address');
  process.exit(2);
}
const jsonl = <T>(file: string): T[] =>
  readFileSync(join(dir, file), 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => JSON.parse(l) as T);
const facts = jsonl<Fact>('facts.jsonl');
const cases = jsonl<RetrievalCase>('cases.jsonl');

/** Facts in a temporary table; ranking as in pg-memory-repository.searchText. */
async function textRetriever(
  url: string,
): Promise<{ retrieve: Retriever; close: () => Promise<void> }> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(
    "CREATE TEMP TABLE facts (id text PRIMARY KEY, content text, tsv tsvector GENERATED ALWAYS AS (to_tsvector('turkish', content)) STORED)",
  );
  for (const f of facts)
    await client.query('INSERT INTO facts (id, content) VALUES ($1, $2)', [f.id, f.content]);
  return {
    retrieve: async (query) =>
      (
        await client.query<{ id: string }>(
          `WITH q AS (
             SELECT to_tsquery('simple', coalesce(string_agg(quote_literal(l), ' | '), '')) AS tsq
               FROM unnest(tsvector_to_array(to_tsvector('turkish', $1))) AS l)
           SELECT id FROM facts, q WHERE tsv @@ q.tsq ORDER BY ts_rank_cd(tsv, q.tsq) DESC, id LIMIT 20`,
          [query],
        )
      ).rows.map((r) => r.id),
    close: () => client.end(),
  };
}

/** e5 models expect role prefixes; the others take plain text. */
const prefixes = (model: string): [string, string] =>
  model.includes('e5') ? ['query: ', 'passage: '] : ['', ''];

const rows: string[] = [];
const fmt = (r: { recallAt5: number; mrr: number }) =>
  `${r.recallAt5.toFixed(3)} | ${r.mrr.toFixed(3)}`;
const dbUrl = process.env['MELL_DATABASE_URL'];
const text = dbUrl === undefined ? undefined : await textRetriever(dbUrl);
if (text !== undefined)
  rows.push(`| full-text (turkish) | ${fmt(await recall(cases, text.retrieve))} |`);
const allMisses: string[] = [];
for (const model of models) {
  const [q, d] = prefixes(model);
  const vector = await vectorRetriever(facts, ollamaEmbedder(baseUrl, model), q, d);
  const v = await recall(cases, vector);
  rows.push(`| vector ${model} | ${fmt(v)} |`);
  if (text !== undefined) {
    // Full-text weights to compare; the best one goes into the backend (S4).
    let h = await recall(cases, hybrid([text.retrieve, vector]));
    for (const w of [1, 0.5, 0.25]) {
      const r = await recall(cases, hybrid([text.retrieve, vector], [w, 1]));
      rows.push(`| hybrid ${model} + full-text × ${String(w)} (RRF) | ${fmt(r)} |`);
      if (w === 1) h = r;
    }
    allMisses.push(`- ${model} hybrid misses: ${h.misses.join(', ') || 'none'}`);
  }
  allMisses.push(`- ${model} vector misses: ${v.misses.join(', ') || 'none'}`);
}
await text?.close();

const date = new Date().toISOString().slice(0, 10);
const report = `# Retrieval recall (${date})

${String(facts.length)} facts (with distractors), ${String(cases.length)} queries. Target: recall@5 ≥ 0.90 (PLAN 14.4).

| Method | recall@5 | MRR |
| --- | --- | --- |
${rows.join('\n')}

${allMisses.join('\n')}
`;
const out = opt('out');
if (out !== undefined) {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `retrieval-${date}.md`), report);
}
console.log(report);
