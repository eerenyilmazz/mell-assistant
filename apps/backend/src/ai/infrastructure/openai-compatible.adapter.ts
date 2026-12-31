import { z } from 'zod';
import type { SecretStorePort } from '../../secrets/domain/secret-store.js';
import type { AdapterFactory, ChatChunk, ChatMessage, ChatRequest } from '../domain/ports.js';
import { fromWireName, toWireName } from './tool-names.js';

const TIMEOUT_MS = 120_000;

/** One `data:` line of a streamed chat completion; output is untrusted, so it is validated. */
const Chunk = z.object({
  choices: z
    .array(
      z.object({
        delta: z
          .object({
            content: z.string().nullish(),
            tool_calls: z
              .array(
                z.object({
                  index: z.number().int().min(0).max(15),
                  id: z.string().nullish(),
                  function: z
                    .object({ name: z.string().nullish(), arguments: z.string().nullish() })
                    .nullish(),
                }),
              )
              .nullish(),
          })
          .nullish(),
      }),
    )
    .default([]),
  usage: z
    .object({ prompt_tokens: z.number().int(), completion_tokens: z.number().int() })
    .nullish(),
});

const toWire = (m: ChatMessage): Record<string, unknown> => {
  if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
  if (m.role === 'assistant' && m.toolCalls !== undefined && m.toolCalls.length > 0) {
    return {
      role: 'assistant',
      content: m.content === '' ? null : m.content,
      tool_calls: m.toolCalls.map((c) => ({
        id: c.id,
        type: 'function',
        function: { name: toWireName(c.name), arguments: JSON.stringify(c.args) },
      })),
    };
  }
  return { role: m.role, content: m.content };
};

const parseArgs = (raw: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(raw === '' ? '{}' : raw);
    return typeof v === 'object' && v !== null && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : {};
  } catch {
    // Invalid JSON becomes empty arguments; the tool's schema check then refuses the call.
    return {};
  }
};

/**
 * `POST {baseUrl}/chat/completions`, streamed. Serves OpenAI, Google's OpenAI-compatible
 * endpoint and any compatible server (vLLM, LM Studio, OpenRouter). The key, if the provider has
 * one, comes from the secret store and goes only into the Authorization header.
 */
export function openaiCompatibleAdapter(secrets: SecretStorePort): AdapterFactory {
  return (provider) => ({
    async *chat(request: ChatRequest, signal: AbortSignal): AsyncGenerator<ChatChunk> {
      const key = provider.keyRef === undefined ? null : await secrets.get(provider.keyRef);
      if (provider.keyRef !== undefined && (key === null || key === '')) {
        throw new Error(`No API key stored for provider ${provider.id}`);
      }
      const base = provider.baseUrl.endsWith('/') ? provider.baseUrl : `${provider.baseUrl}/`;
      const res = await fetch(new URL('chat/completions', base), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(key === null ? {} : { authorization: `Bearer ${key}` }),
        },
        body: JSON.stringify({
          model: request.model,
          stream: true,
          stream_options: { include_usage: true },
          messages: request.messages.map(toWire),
          ...(request.tools === undefined || request.tools.length === 0
            ? {}
            : {
                tools: request.tools.map((t) => ({
                  type: 'function',
                  function: {
                    name: toWireName(t.name),
                    description: t.description,
                    parameters: t.parameters,
                  },
                })),
              }),
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      });
      if (!res.ok || res.body === null) {
        throw new Error(`Provider ${provider.id} returned ${String(res.status)}`);
      }

      const calls = new Map<number, { id: string; name: string; args: string }>();
      let usage = { inputTokens: 0, outputTokens: 0 };
      const decoder = new TextDecoder();
      let buffer = '';
      let ended = false;
      for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(part, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') {
            ended = true;
            continue;
          }
          const chunk = Chunk.parse(JSON.parse(data));
          if (chunk.usage) {
            usage = {
              inputTokens: chunk.usage.prompt_tokens,
              outputTokens: chunk.usage.completion_tokens,
            };
          }
          const delta = chunk.choices[0]?.delta;
          if (delta?.content) yield { type: 'delta', text: delta.content };
          for (const tc of delta?.tool_calls ?? []) {
            const c = calls.get(tc.index) ?? { id: '', name: '', args: '' };
            calls.set(tc.index, {
              id: tc.id ?? c.id,
              name: c.name + (tc.function?.name ?? ''),
              args: c.args + (tc.function?.arguments ?? ''),
            });
          }
        }
      }
      if (!ended) throw new Error(`Provider ${provider.id}: stream ended without [DONE]`);
      for (const c of [...calls.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v)) {
        if (c.name === '') continue;
        yield {
          type: 'tool_call',
          call: {
            ...(c.id === '' ? {} : { id: c.id }),
            name: fromWireName(c.name),
            args: parseArgs(c.args),
          },
        };
      }
      yield { type: 'done', ...usage };
    },
  });
}
