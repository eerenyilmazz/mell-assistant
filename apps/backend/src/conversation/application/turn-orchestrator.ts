import type { Logger } from 'pino';
import { ModelGateway } from '../../ai/application/model-gateway.js';
import { DataTierViolation } from '../../ai/domain/data-tier.js';
import type { ChatMessage, ChatRequest } from '../../ai/domain/ports.js';
import { ApiError } from '../../common/api-error.js';
import type { ConversationContext, TurnRepository } from '../domain/turn.js';

export interface TurnInput {
  readonly conversationId: string;
  readonly content: string;
  readonly idempotencyKey: string;
  readonly correlationId: string;
}

export type TurnEvent =
  | { readonly type: 'turn.started'; readonly turnId: string; readonly model: string }
  | { readonly type: 'delta'; readonly turnId: string; readonly text: string }
  | {
      readonly type: 'turn.completed';
      readonly turnId: string;
      readonly replayed: boolean;
      readonly usage: { readonly inputTokens: number; readonly outputTokens: number };
      readonly durationMs: number;
    }
  | { readonly type: 'turn.cancelled'; readonly turnId: string };

export interface TurnOptions {
  readonly timeoutMs: number;
  readonly historyLimit: number;
}

const DEFAULTS: TurnOptions = { timeoutMs: 120_000, historyLimit: 20 };

const USER_TEXT = { kind: 'user-text', tainted: false, sensitive: false } as const;

/**
 * PLAN 6.5, v0.1 scope: intake, context, generate, respond and record. Policy and execute (tool
 * stages) arrive with the tools module in Phase 2. Every stage logs the correlation id.
 */
export class TurnOrchestrator {
  private readonly options: TurnOptions;

  constructor(
    private readonly repo: TurnRepository,
    private readonly gateway: ModelGateway,
    private readonly log: Logger,
    options: Partial<TurnOptions> = {},
  ) {
    this.options = { ...DEFAULTS, ...options };
  }

  async *run(input: TurnInput, signal: AbortSignal): AsyncGenerator<TurnEvent> {
    // Stage 1: intake.
    const conversation = await this.repo.loadConversation(input.conversationId);
    if (conversation === undefined) throw new ApiError(404, 'NOT_FOUND');

    const opened = await this.repo.openTurn({
      conversationId: input.conversationId,
      personaId: conversation.personaId,
      correlationId: input.correlationId,
      idempotencyKey: input.idempotencyKey,
      userText: input.content,
    });

    if (opened.kind === 'existing') {
      const { turn } = opened;
      if (turn.userText !== input.content) {
        throw new ApiError(
          409,
          'IDEMPOTENCY_KEY_REUSED',
          'This key was used with a different message.',
        );
      }
      if (turn.status === 'completed' && turn.assistantText !== null) {
        // REL-01: a retry gets the first result, never a second turn.
        yield { type: 'turn.started', turnId: turn.id, model: conversation.modelName };
        yield { type: 'delta', turnId: turn.id, text: turn.assistantText };
        yield {
          type: 'turn.completed',
          turnId: turn.id,
          replayed: true,
          usage: { inputTokens: 0, outputTokens: 0 },
          durationMs: 0,
        };
        return;
      }
      throw new ApiError(409, 'TURN_IN_PROGRESS', `The turn is ${turn.status}.`);
    }

    const turnId = opened.turnId;
    const log = this.log.child({ correlationId: input.correlationId, turnId });
    yield { type: 'turn.started', turnId, model: conversation.modelName };

    let finished = false;
    try {
      // Stage 2: context build.
      const request = await this.buildRequest(conversation, input.content);

      // Stages 3 and 6: generate and respond, bounded by the caller's signal and a timeout.
      const turnSignal = AbortSignal.any([signal, AbortSignal.timeout(this.options.timeoutMs)]);
      const startedAt = Date.now();
      let firstTokenAt: number | null = null;
      let text = '';
      let usage = { inputTokens: 0, outputTokens: 0 };
      for await (const chunk of this.gateway.chat(conversation.providerId, request, turnSignal)) {
        if (chunk.type === 'delta') {
          firstTokenAt ??= Date.now();
          text += chunk.text;
          yield { type: 'delta', turnId, text: chunk.text };
        } else {
          usage = { inputTokens: chunk.inputTokens, outputTokens: chunk.outputTokens };
        }
      }
      if (signal.aborted) throw signal.reason;

      // Stage 7: record.
      await this.repo.complete({
        turnId,
        modelId: conversation.modelId,
        assistantText: text,
        usage: {
          ...usage,
          ttftMs: firstTokenAt === null ? null : firstTokenAt - startedAt,
          totalMs: Date.now() - startedAt,
        },
      });
      finished = true;
      log.info({ stage: 'record', outputTokens: usage.outputTokens }, 'turn completed');
      yield {
        type: 'turn.completed',
        turnId,
        replayed: false,
        usage,
        durationMs: Date.now() - startedAt,
      };
    } catch (error) {
      if (signal.aborted) {
        await this.repo.finish(turnId, 'cancelled');
        finished = true;
        log.info({ stage: 'generate' }, 'turn cancelled');
        yield { type: 'turn.cancelled', turnId };
        return;
      }
      await this.repo.finish(turnId, 'failed');
      finished = true;
      if (error instanceof DataTierViolation) {
        log.warn({ errorCode: 'DATA_TIER_INSUFFICIENT' }, 'data tier refused the context');
        throw new ApiError(422, 'DATA_TIER_INSUFFICIENT', error.reason);
      }
      log.error({ stage: 'generate', errorCode: 'INTERNAL' }, 'turn failed');
      throw error;
    } finally {
      // The consumer stopped reading (client disconnected): the turn is cancelled, not left open.
      if (!finished) await this.repo.finish(turnId, 'cancelled');
    }
  }

  /** Persona, history, then the new message. Each block states its provenance. */
  private async buildRequest(
    conversation: ConversationContext,
    content: string,
  ): Promise<ChatRequest> {
    const history = await this.repo.history(conversation.conversationId, this.options.historyLimit);
    const body: ChatMessage[] = [
      ...history.map((m) => ({
        role: m.role,
        content: m.content,
        source: { ...USER_TEXT, tainted: m.tainted },
      })),
      { role: 'user', content, source: USER_TEXT },
    ];
    const base = { model: conversation.modelName, profile: conversation.profile };
    if (conversation.personaPrompt === null) return { ...base, messages: body };

    const withPersona: ChatRequest = {
      ...base,
      messages: [
        {
          role: 'system',
          content: conversation.personaPrompt,
          source: { kind: 'system', tainted: false, sensitive: false },
        },
        ...body,
      ],
    };
    // A may-train or unknown provider gets no persona layer (PLAN 7.6: only the user's own text);
    // it is dropped rather than sent. Any other violation still stops the turn.
    return this.gateway.violation(conversation.providerId, withPersona) === null
      ? withPersona
      : { ...base, messages: body };
  }
}
