import type { ToolCallRequest, ToolSpec } from '../../ai/domain/ports.js';

export type TurnStatus = 'in_progress' | 'completed' | 'cancelled' | 'failed' | 'interrupted';

/**
 * PLAN 12.7: a paid provider runs only under its monthly cap. Returns why a turn may not run, or
 * null. Checked before the turn starts; one turn may overshoot the cap by its own cost.
 */
export interface SpendGuard {
  refusal(providerId: string, modelId: string): Promise<string | null>;
}

export interface ConversationContext {
  readonly conversationId: string;
  readonly profile: string;
  readonly profileId: string;
  /** Memory scope of the conversation; null reads and writes global memory. */
  readonly scopeId: string | null;
  readonly providerId: string;
  readonly modelId: string;
  readonly modelName: string;
  readonly personaId: string;
  /** Rendered persona layer (PLAN 6.13), or null when the persona has no settings. */
  readonly personaPrompt: string | null;
}

export interface HistoryMessage {
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly tainted: boolean;
}

export interface ExistingTurn {
  readonly id: string;
  readonly status: TurnStatus;
  readonly userText: string;
  readonly assistantText: string | null;
}

export interface TurnUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly ttftMs: number | null;
  readonly totalMs: number;
}

export interface OpenTurnArgs {
  readonly conversationId: string;
  readonly personaId: string;
  readonly correlationId: string;
  readonly idempotencyKey: string;
  readonly userText: string;
}

export type OpenTurnResult =
  | { readonly kind: 'opened'; readonly turnId: string; readonly messageId: string }
  | { readonly kind: 'existing'; readonly turn: ExistingTurn };

/** Persistence port of the turn pipeline; the PostgreSQL adapter lives in `infrastructure`. */
export interface TurnRepository {
  loadConversation(conversationId: string): Promise<ConversationContext | undefined>;
  /** Stage 1: insert the turn and the user message, or return the turn that owns the key. */
  openTurn(args: OpenTurnArgs): Promise<OpenTurnResult>;
  /** Completed turns only, oldest first. */
  history(conversationId: string, limit: number): Promise<HistoryMessage[]>;
  /** Stage 7: assistant message, usage log and status in one transaction. */
  complete(args: {
    turnId: string;
    modelId: string;
    assistantText: string;
    /** The turn read untrusted content; its answer is tainted too (PLAN 9.3). */
    tainted: boolean;
    taintSources: readonly string[];
    usage: TurnUsage;
  }): Promise<void>;
  finish(turnId: string, status: 'cancelled' | 'failed'): Promise<void>;
  /** At startup: turns left `in_progress` by a crash become `interrupted`. */
  markInterrupted(): Promise<number>;
}

export interface RecalledFact {
  readonly id: string;
  readonly content: string;
  readonly sensitive: boolean;
}

/** What the turn pipeline needs from the memory module (PLAN 10.3, 10.4). */
export interface TurnMemoryPort {
  /** Current, confirmed facts for the context, within the memory token budget. */
  recall(
    profileId: string,
    scopeId: string | null,
    query: string,
  ): Promise<readonly RecalledFact[]>;
  /** An explicit "remember" from the user; a tainted turn stores only a candidate (SEC-02). */
  remember(args: {
    readonly profileId: string;
    readonly scopeId: string | null;
    readonly content: string;
    readonly tainted: boolean;
    readonly messageId: string;
  }): Promise<{ readonly id: string; readonly confirmed: boolean }>;
}

/** The user's own message of a completed turn. */
export interface ObservedMessage {
  readonly profileId: string;
  /** The profile's name, as the data-tier check wants it. */
  readonly profile: string;
  readonly scopeId: string | null;
  readonly messageId: string;
  readonly content: string;
  /** The turn read untrusted content; what it proposes is marked (PLAN 10.6). */
  readonly tainted: boolean;
}

/** Assisted memory (P4-10): told about a message, it may propose candidates later, on its own. */
export interface TurnLearningPort {
  /** Returns at once and never throws; the turn does not wait for it. */
  observe(message: ObservedMessage): void;
}

/** What a tool call in a turn came to, as the turn pipeline needs it. */
export type ToolCallOutcome =
  | {
      readonly kind: 'result';
      /** Text for the model; untrusted unless the tool is structured-only. */
      readonly content: string;
      readonly refused: boolean;
      /** The turn's taint after this call (PLAN 9.3). */
      readonly tainted: boolean;
    }
  | { readonly kind: 'approval_required'; readonly approvalId: string; readonly expiresAt: string }
  | { readonly kind: 'blocked'; readonly reason: string }
  | { readonly kind: 'error'; readonly reason: string };

/** What the turn pipeline needs from the tools module; every call passes the tool gate. */
export interface TurnToolsPort {
  /** The tools of this profile's enabled packs plus the core tools (ADR 0019). */
  offered(profileId: string): Promise<readonly ToolSpec[]>;
  call(
    call: ToolCallRequest,
    signal: AbortSignal,
    tainted: boolean,
    profileId: string,
  ): Promise<ToolCallOutcome>;
  /** Runs an approved call once (PLAN 9.4); a changed target asks for a new approval. */
  runApproved(
    approvalId: string,
    signal: AbortSignal,
  ): Promise<{ readonly tool: string; readonly outcome: ToolCallOutcome }>;
}
