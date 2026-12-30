#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { loadFile, markdown, parseCases, parseRecorded, run } from './run.js';

// Usage: mell-eval <cases.jsonl> <recorded.jsonl> [--out docs/benchmarks]
const [casesPath, recordedPath, ...rest] = process.argv.slice(2);
if (casesPath === undefined || recordedPath === undefined) {
  console.error('usage: mell-eval <cases.jsonl> <recorded.jsonl> [--out <dir>]');
  process.exit(2);
}
const outDir = rest[0] === '--out' ? rest[1] : undefined;

const cases = parseCases(loadFile(casesPath));
const report = run(cases, parseRecorded(loadFile(recordedPath)));
const set = basename(dirname(casesPath));
let commit = 'unknown';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
} catch {
  /* not a git checkout */
}
const text = markdown(set, report, {
  date: new Date().toISOString().slice(0, 10),
  commit,
  responses: basename(recordedPath),
});
if (outDir !== undefined) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `${set}-${new Date().toISOString().slice(0, 10)}.md`), text);
}
console.log(text);
process.exit(report.failures.length > 0 || report.missing.length > 0 ? 1 : 0);
