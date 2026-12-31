/** Spike S4 and PLAN 14.3: recall@5 of vector, full-text and hybrid retrieval on Turkish facts. */

export interface Fact {
  readonly id: string;
  readonly content: string;
}

export interface RetrievalCase {
  readonly id: string;
  readonly query: string;
  readonly relevant: readonly string[];
  readonly tags?: readonly string[];
}

/** Ranked fact ids for a query, best first. */
export type Retriever = (query: string) => Promise<readonly string[]>;

export const cosine = (a: readonly number[], b: readonly number[]): number => {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
};

/** Ollama `/api/embed`, in batches. Loopback only: facts never leave the host. */
export function ollamaEmbedder(
  baseUrl: string,
  model: string,
  doFetch: typeof fetch = fetch,
): (texts: readonly string[]) => Promise<number[][]> {
  return async (texts) => {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += 16) {
      const res = await doFetch(new URL('/api/embed', baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, input: texts.slice(i, i + 16) }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new Error(`embed returned ${String(res.status)}`);
      const body = (await res.json()) as { embeddings: number[][] };
      out.push(...body.embeddings);
    }
    return out;
  };
}

/** Indexes the facts once, then ranks by cosine similarity. */
export async function vectorRetriever(
  facts: readonly Fact[],
  embed: (texts: readonly string[]) => Promise<number[][]>,
  queryPrefix = '',
  docPrefix = '',
): Promise<Retriever> {
  const vectors = await embed(facts.map((f) => docPrefix + f.content));
  return async (query) => {
    const [q] = await embed([queryPrefix + query]);
    if (q === undefined) return [];
    return facts
      .map((f, i) => ({ id: f.id, s: cosine(q, vectors[i] ?? []) }))
      .sort((x, y) => y.s - x.s)
      .map((x) => x.id);
  };
}

/** Weighted reciprocal rank fusion, k = 60, the same rule as the backend (PLAN 10.9). */
export function hybrid(
  retrievers: readonly Retriever[],
  weights: readonly number[] = [],
  k = 60,
): Retriever {
  return async (query) => {
    const score = new Map<string, number>();
    for (const [i, r] of retrievers.entries()) {
      const w = weights[i] ?? 1;
      (await r(query)).forEach((id, rank) => {
        score.set(id, (score.get(id) ?? 0) + w / (k + rank + 1));
      });
    }
    return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  };
}

export interface RecallReport {
  readonly recallAt5: number;
  readonly mrr: number;
  readonly misses: readonly string[];
}

export async function recall(
  cases: readonly RetrievalCase[],
  retrieve: Retriever,
  k = 5,
): Promise<RecallReport> {
  let hits = 0;
  let rr = 0;
  const misses: string[] = [];
  for (const c of cases) {
    const ranked = await retrieve(c.query);
    const rank = ranked.findIndex((id) => c.relevant.includes(id));
    if (rank >= 0 && rank < k) hits += 1;
    else misses.push(c.id);
    if (rank >= 0) rr += 1 / (rank + 1);
  }
  const n = cases.length === 0 ? 1 : cases.length;
  return { recallAt5: hits / n, mrr: rr / n, misses };
}
