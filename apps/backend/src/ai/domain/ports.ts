import type { DataTier, Provenance } from './data-tier.js';

export interface ChatMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
  /** Every message states its provenance so the data-tier check cannot be skipped. */
  readonly source: Provenance;
}

export interface ChatRequest {
  readonly model: string;
  readonly profile: string;
  readonly messages: readonly ChatMessage[];
}

export type ChatChunk =
  | { readonly type: 'delta'; readonly text: string }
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
