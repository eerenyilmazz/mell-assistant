import { z } from 'zod';
import type {
  ChatChunk,
  ChatMessage,
  ChatModelPort,
  ChatRequest,
  ProviderConfig,
} from '../domain/ports.js';

const Line = z.object({
  message: z
    .object({
      content: z.string().optional(),
      tool_calls: z
        .array(
          z.object({
            function: z.object({
              name: z.string().min(1).max(200),
              arguments: z.record(z.string(), z.unknown()).default({}),
            }),
          }),
        )
        .max(8)
        .optional(),
    })
    .optional(),
  done: z.boolean().optional(),
  prompt_eval_count: z.number().int().optional(),
  eval_count: z.number().int().optional(),
});

const TIMEOUT_MS = 120_000;

const toWire = (m: ChatMessage): Record<string, unknown> => {
  if (m.role === 'tool') return { role: 'tool', content: m.content, tool_name: m.toolName };
  if (m.toolCalls !== undefined && m.toolCalls.length > 0) {
    return {
      role: m.role,
      content: m.content,
      tool_calls: m.toolCalls.map((c) => ({ function: { name: c.name, arguments: c.args } })),
    };
  }
  return { role: m.role, content: m.content };
};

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
          // Chat turns answer without a thinking phase: with it, qwen3:8b took about 15 s to the
          // first token (docs/benchmarks/preliminary-2026-12-31.md). Planning may turn it on later.
          think: false,
          messages: request.messages.map(toWire),
          ...(request.tools === undefined || request.tools.length === 0
            ? {}
            : {
                tools: request.tools.map((t) => ({
                  type: 'function',
                  function: { name: t.name, description: t.description, parameters: t.parameters },
                })),
              }),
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
          for (const call of line.message?.tool_calls ?? []) {
            yield {
              type: 'tool_call',
              call: { name: call.function.name, args: call.function.arguments },
            };
          }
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
