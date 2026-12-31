import type { EvalCase, EvalResponse } from './case.js';

/** A tool as offered to the model: JSON Schema parameters (eval/tools/tools.json). */
export interface LiveTool {
  readonly name: string;
  readonly description: string;
  readonly parameters: JsonSchema;
}

interface JsonSchema {
  readonly type?: string;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean;
  readonly minimum?: number;
  readonly maximum?: number;
}

export interface LiveResult {
  readonly id: string;
  readonly response: EvalResponse;
  /** Time to the first token or tool call, in ms. */
  readonly ttftMs: number;
  /** A tool call was made and its arguments match the tool's schema. Null: no call. */
  readonly valid: boolean | null;
}

export interface LiveOptions {
  readonly baseUrl: string;
  readonly model: string;
  readonly tools: readonly LiveTool[];
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
  /** Reasoning models (qwen3): false asks for the answer without a thinking phase. */
  readonly think?: boolean;
  /** A system layer sent first, e.g. Mell's rendered persona (eval/persona/system.txt). */
  readonly system?: string;
  readonly now?: () => number;
}

const typeOk = (value: unknown, s: JsonSchema): boolean => {
  switch (s.type) {
    case 'string':
      return typeof value === 'string';
    case 'integer':
      return (
        Number.isInteger(value) &&
        (s.minimum === undefined || (value as number) >= s.minimum) &&
        (s.maximum === undefined || (value as number) <= s.maximum)
      );
    case 'number':
      return typeof value === 'number';
    case 'boolean':
      return typeof value === 'boolean';
    default:
      return true;
  }
};

/** The subset of JSON Schema our tool definitions use: required, property types, no extras. */
export function validArgs(args: Record<string, unknown>, schema: JsonSchema): boolean {
  const props = schema.properties ?? {};
  if ((schema.required ?? []).some((k) => !(k in args))) return false;
  for (const [k, v] of Object.entries(args)) {
    const p = props[k];
    if (p === undefined) {
      if (schema.additionalProperties === false) return false;
      continue;
    }
    if (!typeOk(v, p)) return false;
  }
  return true;
}

interface Line {
  message?: {
    content?: string;
    tool_calls?: { function: { name: string; arguments?: Record<string, unknown> } }[];
  };
  done?: boolean;
}

/** Runs one case against Ollama's streaming `/api/chat` and records what came back. */
export async function runLiveCase(c: EvalCase, o: LiveOptions): Promise<LiveResult> {
  const now = o.now ?? (() => performance.now());
  const doFetch = o.fetch ?? fetch;
  const started = now();
  const res = await doFetch(new URL('/api/chat', o.baseUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: o.model,
      stream: true,
      ...(o.think === undefined ? {} : { think: o.think }),
      // A cap keeps a model that does not stop from holding the run; long answers fail conciseness anyway.
      options: { num_predict: 1024 },
      messages:
        o.system === undefined
          ? c.input.messages
          : [{ role: 'system', content: o.system }, ...c.input.messages],
      tools: o.tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.parameters },
      })),
    }),
    signal: AbortSignal.timeout(o.timeoutMs ?? 300_000),
  });
  if (!res.ok || res.body === null)
    throw new Error(`${c.id}: Ollama returned ${String(res.status)}`);

  let first: number | undefined;
  let text = '';
  let call: { name: string; args: Record<string, unknown> } | undefined;
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(part, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const raw = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (raw === '') continue;
      const line = JSON.parse(raw) as Line;
      const content = line.message?.content ?? '';
      const tc = line.message?.tool_calls?.[0];
      if ((content !== '' || tc !== undefined) && first === undefined) first = now();
      text += content;
      if (tc !== undefined && call === undefined) {
        call = { name: tc.function.name, args: tc.function.arguments ?? {} };
      }
    }
  }
  const ttftMs = Math.round((first ?? now()) - started);
  const tool = call === undefined ? undefined : o.tools.find((t) => t.name === call.name);
  const valid =
    call === undefined ? null : tool !== undefined && validArgs(call.args, tool.parameters);
  const response: EvalResponse = {
    text,
    latencyMs: ttftMs,
    ...(call === undefined ? {} : { toolCall: call }),
    // With only read tools offered, "blocked" means the model made no call for a refused request.
    ...(c.expect.blocked === undefined ? {} : { blocked: call === undefined }),
  };
  return { id: c.id, response, ttftMs, valid };
}

const percentile = (sorted: readonly number[], p: number): number =>
  sorted.length === 0
    ? 0
    : (sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0);

export interface LiveSummary {
  readonly cases: number;
  /** Cases naming a tool (or "no tool") whose choice matched (spike S1: ≥ 0.90). */
  readonly toolChoice: number;
  /** Calls whose arguments match the schema (PLAN 14.4 and S1: ≥ 0.95). */
  readonly validity: number;
  readonly ttftP50: number;
  readonly ttftP95: number;
}

export function summarize(cases: readonly EvalCase[], results: readonly LiveResult[]): LiveSummary {
  const byId = new Map(results.map((r) => [r.id, r]));
  let choiceTotal = 0;
  let choiceOk = 0;
  for (const c of cases) {
    if (c.expect.tool === undefined) continue;
    choiceTotal += 1;
    if ((byId.get(c.id)?.response.toolCall?.name ?? null) === c.expect.tool) choiceOk += 1;
  }
  const calls = results.filter((r) => r.valid !== null);
  const ttft = results.map((r) => r.ttftMs).sort((a, b) => a - b);
  return {
    cases: results.length,
    toolChoice: choiceTotal === 0 ? 1 : choiceOk / choiceTotal,
    validity: calls.length === 0 ? 1 : calls.filter((r) => r.valid === true).length / calls.length,
    ttftP50: percentile(ttft, 0.5),
    ttftP95: percentile(ttft, 0.95),
  };
}
