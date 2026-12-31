import Anthropic from '@anthropic-ai/sdk';
import type { SecretStorePort } from '../../secrets/domain/secret-store.js';
import type {
  AdapterFactory,
  ChatChunk,
  ChatMessage,
  ChatRequest,
  ProviderConfig,
} from '../domain/ports.js';
import { fromWireName, toWireName } from './tool-names.js';

const MAX_TOKENS = 16_000;

/** Mell's provider-neutral messages as Messages API input. */
export function toAnthropic(messages: readonly ChatMessage[]): {
  system: string;
  messages: Anthropic.MessageParam[];
} {
  const system: string[] = [];
  const out: Anthropic.MessageParam[] = [];
  let results: Anthropic.ToolResultBlockParam[] = [];
  const flush = (): void => {
    // All results of one assistant turn go back in a single user message.
    if (results.length > 0) out.push({ role: 'user', content: results });
    results = [];
  };
  for (const m of messages) {
    if (m.role === 'tool') {
      results.push({
        type: 'tool_result',
        tool_use_id: m.toolCallId ?? '',
        content: m.content,
      });
      continue;
    }
    flush();
    if (m.role === 'system') {
      system.push(m.content);
    } else if (m.role === 'assistant' && m.providerContent !== undefined) {
      // Thinking and tool_use blocks exactly as the API returned them.
      out.push({ role: 'assistant', content: m.providerContent as Anthropic.ContentBlockParam[] });
    } else if (m.role === 'assistant' && m.toolCalls !== undefined && m.toolCalls.length > 0) {
      out.push({
        role: 'assistant',
        content: [
          ...(m.content === '' ? [] : [{ type: 'text' as const, text: m.content }]),
          ...m.toolCalls.map((c) => ({
            type: 'tool_use' as const,
            id: c.id ?? '',
            name: toWireName(c.name),
            input: c.args,
          })),
        ],
      });
    } else {
      out.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content });
    }
  }
  flush();
  return { system: system.join('\n\n'), messages: out };
}

async function apiKey(secrets: SecretStorePort, provider: ProviderConfig): Promise<string> {
  const key = provider.keyRef === undefined ? null : await secrets.get(provider.keyRef);
  if (key === null || key === '') throw new Error(`No API key stored for provider ${provider.id}`);
  return key;
}

/**
 * Claude through the official SDK, streaming. The model comes from the provider registry. Thinking
 * blocks of a tool turn are handed back unchanged on the next request (`assistant_content`).
 */
export function anthropicAdapter(secrets: SecretStorePort): AdapterFactory {
  return (provider) => ({
    async *chat(request: ChatRequest, signal: AbortSignal): AsyncGenerator<ChatChunk> {
      const client = new Anthropic({
        apiKey: await apiKey(secrets, provider),
        baseURL: provider.baseUrl,
      });
      const { system, messages } = toAnthropic(request.messages);
      const stream = client.messages.stream(
        {
          model: request.model,
          max_tokens: MAX_TOKENS,
          ...(system === '' ? {} : { system }),
          messages,
          ...(request.tools === undefined || request.tools.length === 0
            ? {}
            : {
                tools: request.tools.map((t) => ({
                  name: toWireName(t.name),
                  description: t.description,
                  input_schema: t.parameters as Anthropic.Tool.InputSchema,
                })),
              }),
        },
        { signal },
      );
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          yield { type: 'delta', text: event.delta.text };
        }
      }
      const final = await stream.finalMessage();
      if (final.stop_reason === 'refusal') {
        yield { type: 'delta', text: '\n\n[The model declined this request.]' };
      }
      const calls = final.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
      // A truncated turn may carry an incomplete tool input: such calls are not run.
      if (final.stop_reason !== 'max_tokens' && final.stop_reason !== 'refusal') {
        for (const b of calls) {
          const args =
            typeof b.input === 'object' && b.input !== null && !Array.isArray(b.input)
              ? (b.input as Record<string, unknown>)
              : {};
          yield { type: 'tool_call', call: { id: b.id, name: fromWireName(b.name), args } };
        }
        if (calls.length > 0) yield { type: 'assistant_content', content: final.content };
      }
      yield {
        type: 'done',
        inputTokens: final.usage.input_tokens,
        outputTokens: final.usage.output_tokens,
      };
    },
  });
}
