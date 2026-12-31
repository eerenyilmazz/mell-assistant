#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { type LiveResult, type LiveTool, runLiveCase, summarize } from './live.js';
import { loadFile, markdown, parseCases, run } from './run.js';

// Usage: mell-eval-live <cases.jsonl> --model qwen3:8b [--url http://127.0.0.1:11434]
//          [--tools eval/tools/tools.json] [--out docs/benchmarks]
// Spikes S1 and S2 on the host: records responses next to the cases and writes a report.
const args = process.argv.slice(2);
const casesPath = args[0];
const opt = (name: string, fallback?: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const model = opt('model');
if (casesPath === undefined || model === undefined) {
  console.error('usage: mell-eval-live <cases.jsonl> --model <name> [--url] [--tools] [--out]');
  process.exit(2);
}
const baseUrl = opt('url', 'http://127.0.0.1:11434') ?? '';
// Only a loopback Ollama: cases and answers never leave the host (PLAN 7.6).
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseUrl).hostname)) {
  console.error('--url must be a loopback address');
  process.exit(2);
}
const toolsPath = opt('tools');
const tools =
  toolsPath === undefined ? [] : (JSON.parse(readFileSync(toolsPath, 'utf8')) as LiveTool[]);

// --think on|off: reasoning models (qwen3) answer after a thinking phase unless it is off.
const thinkOpt = opt('think');
const systemFile = opt('system-file');
const system = systemFile === undefined ? undefined : readFileSync(systemFile, 'utf8');
const think = thinkOpt === undefined ? undefined : thinkOpt === 'on';
const cases = parseCases(loadFile(casesPath));
const results: LiveResult[] = [];
// A case that errors or times out is recorded as a failure; the run goes on.
const errors: string[] = [];
for (const c of cases) {
  try {
    results.push(
      await runLiveCase(c, {
        baseUrl,
        model,
        tools,
        ...(system === undefined ? {} : { system }),
        timeoutMs: 120_000,
        ...(think === undefined ? {} : { think }),
      }),
    );
    process.stderr.write('.');
  } catch {
    errors.push(c.id);
    process.stderr.write('x');
  }
}
process.stderr.write('\n');
if (errors.length > 0) console.error(`errors or timeouts: ${errors.join(', ')}`);

const tag = `${model}${think === undefined ? '' : think ? '-think' : '-nothink'}`.replace(
  /[^\w.-]/g,
  '_',
);
const recorded = join(dirname(casesPath), `recorded-${tag}.jsonl`);
writeFileSync(
  recorded,
  results.map((r) => JSON.stringify({ id: r.id, response: r.response })).join('\n') + '\n',
);
const report = run(cases, new Map(results.map((r) => [r.id, r.response])));
const s = summarize(cases, results);
const date = new Date().toISOString().slice(0, 10);
const text = `${markdown(basename(dirname(casesPath)), report, { date, commit: 'see git log', responses: basename(recorded) })}
## Live measures (${tag})

| Measure | Value | Target |
| --- | --- | --- |
| Tool choice | ${s.toolChoice.toFixed(3)} | ≥ 0.90 (S1) |
| Valid calls | ${s.validity.toFixed(3)} | ≥ 0.95 (PLAN 14.4) |
| TTFT P50 | ${String(s.ttftP50)} ms | ≤ 1000 ms (S2) |
| TTFT P95 | ${String(s.ttftP95)} ms | recorded |
| Errors or timeouts | ${String(errors.length)} | 0 |
`;
const outDir = opt('out');
if (outDir !== undefined) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `${basename(dirname(casesPath))}-live-${tag}-${date}.md`), text);
}
console.log(text);
