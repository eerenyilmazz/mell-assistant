import { readFileSync } from 'node:fs';
import { EvalCase, EvalResponse } from './case.js';
import { grade, type Grade } from './grade.js';

const lines = (text: string): string[] => text.split('\n').filter((l) => l.trim() !== '');

/** Loads and validates a JSONL set; a bad line fails loudly with its number. */
export function parseCases(text: string): EvalCase[] {
  return lines(text).map((line, i) => {
    const parsed = EvalCase.safeParse(JSON.parse(line));
    if (!parsed.success) throw new Error(`case line ${String(i + 1)}: ${parsed.error.message}`);
    return parsed.data;
  });
}

/** Recorded responses: one `{ "id": ..., "response": {...} }` per line. */
export function parseRecorded(text: string): Map<string, EvalResponse> {
  const out = new Map<string, EvalResponse>();
  for (const line of lines(text)) {
    const o = JSON.parse(line) as { id: string; response: unknown };
    out.set(o.id, EvalResponse.parse(o.response));
  }
  return out;
}

export interface Report {
  readonly total: number;
  readonly passed: number;
  readonly failures: readonly Grade[];
  readonly missing: readonly string[];
}

export function run(
  cases: readonly EvalCase[],
  responses: ReadonlyMap<string, EvalResponse>,
): Report {
  const failures: Grade[] = [];
  const missing: string[] = [];
  let passed = 0;
  for (const c of cases) {
    const r = responses.get(c.id);
    if (r === undefined) {
      missing.push(c.id);
      continue;
    }
    const g = grade(c, r);
    if (g.pass) passed += 1;
    else failures.push(g);
  }
  return { total: cases.length, passed, failures, missing };
}

export const loadFile = (path: string): string => readFileSync(path, 'utf8');

export function markdown(set: string, report: Report, meta: Record<string, string>): string {
  const rate = report.total === 0 ? 0 : (report.passed / report.total) * 100;
  const head = Object.entries(meta).map(([k, v]) => `| ${k} | ${v} |`);
  const fails = report.failures.map((f) => `- \`${f.id}\`: ${f.reasons.join('; ')}`);
  return [
    `# ${set} run`,
    '',
    '| Field | Value |',
    '| --- | --- |',
    ...head,
    `| passed | ${String(report.passed)} / ${String(report.total)} (${rate.toFixed(1)}%) |`,
    `| missing responses | ${String(report.missing.length)} |`,
    '',
    ...(fails.length > 0 ? ['## Failures', '', ...fails, ''] : []),
  ].join('\n');
}
