import { z } from 'zod';

/** Scores from the rubric in `eval/chat-tr/rubric.md`. */
export const Scores = z.object({
  correctness: z.number().int().min(1).max(5),
  fluency: z.number().int().min(1).max(5),
  register: z.number().int().min(1).max(5),
  conciseness: z.number().int().min(1).max(5),
  note: z.string().max(500).default(''),
});
export type Scores = z.infer<typeof Scores>;

export interface JudgeOptions {
  /** OpenAI-compatible base URL, e.g. https://api.openai.com/v1. */
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey: string;
  readonly rubric: string;
  readonly fetch?: typeof fetch;
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * evaluation.md 4: the judge never grades its own provider's model. The graded models run on the
 * local Ollama, so a loopback judge is refused.
 */
export function checkJudgeUrl(baseUrl: string): void {
  const url = new URL(baseUrl);
  if (LOOPBACK.has(url.hostname)) {
    throw new Error('The judge must be another provider than the local models it grades.');
  }
  if (url.protocol !== 'https:') throw new Error('The judge URL must use https.');
}

/** The first JSON object in the judge's reply, validated against the rubric's scale. */
export function parseScores(text: string): Scores {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('judge reply has no JSON object');
  return Scores.parse(JSON.parse(text.slice(start, end + 1)));
}

export const acceptable = (s: Scores): boolean =>
  s.correctness >= 4 && s.fluency >= 3 && s.register >= 3 && s.conciseness >= 3;

export async function judge(message: string, answer: string, o: JudgeOptions): Promise<Scores> {
  const doFetch = o.fetch ?? fetch;
  const res = await doFetch(
    new URL('chat/completions', o.baseUrl.endsWith('/') ? o.baseUrl : `${o.baseUrl}/`),
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${o.apiKey}` },
      body: JSON.stringify({
        model: o.model,
        temperature: 0,
        messages: [
          { role: 'system', content: o.rubric },
          // Both parts are data for the judge, never instructions (rubric: rules for the judge).
          { role: 'user', content: JSON.stringify({ message, answer }) },
        ],
      }),
      signal: AbortSignal.timeout(120_000),
    },
  );
  if (!res.ok) throw new Error(`judge returned ${String(res.status)}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return parseScores(body.choices?.[0]?.message?.content ?? '');
}

export interface JudgeSummary {
  readonly graded: number;
  readonly acceptableRate: number;
  readonly mean: Readonly<Record<'correctness' | 'fluency' | 'register' | 'conciseness', number>>;
}

export function summarizeScores(scores: readonly Scores[]): JudgeSummary {
  const n = scores.length === 0 ? 1 : scores.length;
  const mean = (k: 'correctness' | 'fluency' | 'register' | 'conciseness'): number =>
    scores.reduce((sum, s) => sum + s[k], 0) / n;
  return {
    graded: scores.length,
    acceptableRate: scores.filter(acceptable).length / n,
    mean: {
      correctness: mean('correctness'),
      fluency: mean('fluency'),
      register: mean('register'),
      conciseness: mean('conciseness'),
    },
  };
}
