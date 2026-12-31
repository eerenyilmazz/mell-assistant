import type { DataTier, Provenance } from './data-tier.js';

/** A call the model asked for. Untrusted: the tool gate validates it before anything runs. */
export interface ToolCallRequest {
  /** The provider's call id; results are sent back with it (Anthropic, OpenAI). */
  readonly id?: string;
  readonly name: string;
  readonly args: Record<string, unknown>;
}

export interface ChatMessage {
  readonly role: 'system' | 'user' | 'assistant' | 'tool';
  readonly content: string;
  /** Every message states its provenance so the data-tier check cannot be skipped. */
  readonly source: Provenance;
  /** Assistant messages: the calls the model made. */
  readonly toolCalls?: readonly ToolCallRequest[];
  /** Tool messages: the tool whose result this is, and the call it answers. */
  readonly toolName?: string;
  readonly toolCallId?: string;
  /**
   * Assistant messages: the provider's own content for this turn, passed back unchanged on the next
   * request (Claude requires its thinking blocks back in a tool loop). Opaque to Mell.
   */
  readonly providerContent?: unknown;
}

/** A tool offered to the model: its pinned definition (PLAN 9.6). */
export interface ToolSpec {
  readonly name: string;
  readonly description: string;
  readonly parameters: unknown;
}

export interface ChatRequest {
  readonly model: string;
  readonly profile: string;
  readonly messages: readonly ChatMessage[];
  readonly tools?: readonly ToolSpec[];
}

export type ChatChunk =
  | { readonly type: 'delta'; readonly text: string }
  | { readonly type: 'tool_call'; readonly call: ToolCallRequest }
  | { readonly type: 'assistant_content'; readonly content: unknown }
  | { readonly type: 'done'; readonly inputTokens: number; readonly outputTokens: number };

/** The only thing business logic knows about a model runtime (PLAN 19 rule 1). */
export interface ChatModelPort {
  chat(request: ChatRequest, signal: AbortSignal): AsyncIterable<ChatChunk>;
}

export type Adapter = 'ollama' | 'anthropic' | 'openai' | 'google' | 'openai-compatible';

export interface ProviderConfig {
  readonly id: string;
  readonly adapter: Adapter;
  readonly baseUrl: string;
  /** Reference into the secret store; never the key itself. */
  readonly keyRef?: string;
  readonly costTier: 'free' | 'paid';
  readonly dataTier: DataTier;
  /** The profile policy lets this provider see `work` data (only meaningful for `no-train`). */
  readonly workAllowed: boolean;
  readonly enabled: boolean;
}

export type AdapterFactory = (provider: ProviderConfig) => ChatModelPort;
