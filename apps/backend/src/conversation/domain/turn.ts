export type TurnStatus = 'in_progress' | 'completed' | 'cancelled' | 'failed' | 'interrupted';

export interface ConversationContext {
  readonly conversationId: string;
  readonly profile: string;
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
  | { readonly kind: 'opened'; readonly turnId: string }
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
    usage: TurnUsage;
  }): Promise<void>;
  finish(turnId: string, status: 'cancelled' | 'failed'): Promise<void>;
  /** At startup: turns left `in_progress` by a crash become `interrupted`. */
  markInterrupted(): Promise<number>;
}
