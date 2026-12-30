import { z } from 'zod';
import type { ChatChunk, ChatModelPort, ChatRequest, ProviderConfig } from '../domain/ports.js';

const Line = z.object({
  message: z.object({ content: z.string() }).optional(),
  done: z.boolean().optional(),
  prompt_eval_count: z.number().int().optional(),
  eval_count: z.number().int().optional(),
});

const TIMEOUT_MS = 120_000;

/** Ollama `/api/chat` streaming (NDJSON). Output is untrusted: each line is validated. */
export function ollamaAdapter(provider: ProviderConfig): ChatModelPort {
  return {
    async *chat(request: ChatRequest, signal: AbortSignal): AsyncGenerator<ChatChunk> {
      const res = await fetch(new URL('/api/chat', provider.baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: request.model,
          stream: true,
          messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      });
      if (!res.ok || res.body === null) throw new Error(`Ollama returned ${String(res.status)}`);

      const decoder = new TextDecoder();
      let buffer = '';
      for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(part, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const raw = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (raw === '') continue;
          const line = Line.parse(JSON.parse(raw));
          if (line.message?.content) yield { type: 'delta', text: line.message.content };
          if (line.done === true) {
            yield {
              type: 'done',
              inputTokens: line.prompt_eval_count ?? 0,
              outputTokens: line.eval_count ?? 0,
            };
            return;
          }
        }
      }
      throw new Error('Ollama stream ended without a done line');
    },
  };
}
