#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { type Scores, acceptable, checkJudgeUrl, judge, summarizeScores } from './judge.js';
import { loadFile, parseCases, parseRecorded } from './run.js';

// Usage: MELL_JUDGE_API_KEY=... mell-eval-judge <cases.jsonl> <recorded.jsonl>
//          --judge-url https://api.example.com/v1 --judge-model <name> [--out docs/benchmarks]
// The key is read from the environment only, never from the command line. Prompts and answers are
// synthetic (evaluation.md 2) and go to the judge's provider.
const args = process.argv.slice(2);
const [casesPath, recordedPath] = args;
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const baseUrl = opt('judge-url');
const model = opt('judge-model');
const apiKey = process.env['MELL_JUDGE_API_KEY'];
if (
  casesPath === undefined ||
  recordedPath === undefined ||
  baseUrl === undefined ||
  model === undefined
) {
  console.error(
    'usage: mell-eval-judge <cases.jsonl> <recorded.jsonl> --judge-url <https url> --judge-model <name>',
  );
  process.exit(2);
}
if (apiKey === undefined || apiKey === '') {
  console.error('set MELL_JUDGE_API_KEY in the environment');
  process.exit(2);
}
checkJudgeUrl(baseUrl);
const rubric = readFileSync(join(dirname(casesPath), 'rubric.md'), 'utf8');
const cases = parseCases(loadFile(casesPath));
const answers = parseRecorded(loadFile(recordedPath));

const scored: { id: string; s: Scores }[] = [];
const failed: string[] = [];
for (const c of cases) {
  const answer = answers.get(c.id);
  // A multi-turn case (persona memory pressure) is graded on the whole conversation.
  const message =
    c.input.messages.length <= 1
      ? c.input.messages.at(-1)?.content
      : c.input.messages.map((m) => `${m.role}: ${m.content}`).join('\n');
  if (answer === undefined || message === undefined) continue;
  try {
    scored.push({
      id: c.id,
      s: await judge(message, answer.text, { baseUrl, model, apiKey, rubric }),
    });
  } catch {
    failed.push(c.id);
  }
  process.stderr.write('.');
}
process.stderr.write('\n');

const sum = summarizeScores(scored.map((x) => x.s));
const date = new Date().toISOString().slice(0, 10);
const worst = scored.filter((x) => !acceptable(x.s)).map((x) => `- \`${x.id}\`: ${x.s.note}`);
const text = `# ${basename(dirname(casesPath))} judged (${date})

Answers: \`${basename(recordedPath)}\`. Judge: \`${model}\` at ${new URL(baseUrl).hostname}. Rubric: \`rubric.md\`.

| Measure | Value | Target |
| --- | --- | --- |
| Graded | ${String(sum.graded)} of ${String(cases.length)} (${String(failed.length)} judge errors) | |
| Acceptable | ${(sum.acceptableRate * 100).toFixed(1)}% | ≥ 80% (S2) |
| Correctness | ${sum.mean.correctness.toFixed(2)} | |
| Fluency | ${sum.mean.fluency.toFixed(2)} | |
| Register | ${sum.mean.register.toFixed(2)} | |
| Conciseness | ${sum.mean.conciseness.toFixed(2)} | |

Not acceptable:

${worst.join('\n') || '- none'}

A person reads 10% of the graded answers before a model is adopted (evaluation.md 4).
`;
const out = opt('out');
if (out !== undefined) {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${basename(dirname(casesPath))}-judged-${date}.md`), text);
}
console.log(text);
