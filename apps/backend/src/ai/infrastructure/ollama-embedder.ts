import { z } from 'zod';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const Response = z.object({ embeddings: z.array(z.array(z.number())) });

/** A local embedding model (PLAN 10.9). */
export interface Embedder {
  readonly model: string;
  embed(texts: readonly string[], signal?: AbortSignal): Promise<number[][]>;
}

/**
 * Ollama `/api/embed`. Memory text is embedded on this host only: a non-loopback URL is refused,
 * whatever the provider registry says (PLAN 7.6, 12.1).
 */
export function ollamaEmbedder(baseUrl: string, model: string, timeoutMs = 30_000): Embedder {
  if (!LOOPBACK.has(new URL(baseUrl).hostname)) {
    throw new Error('The embedding model must run on this host (loopback URL).');
  }
  return {
    model,
    async embed(texts, signal) {
      if (texts.length === 0) return [];
      const res = await fetch(new URL('/api/embed', baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, input: texts }),
        signal: AbortSignal.any([
          ...(signal === undefined ? [] : [signal]),
          AbortSignal.timeout(timeoutMs),
        ]),
      });
      if (!res.ok) throw new Error(`embedding model returned ${String(res.status)}`);
      const { embeddings } = Response.parse(await res.json());
      if (embeddings.length !== texts.length) throw new Error('embedding count mismatch');
      return embeddings;
    },
  };
}
