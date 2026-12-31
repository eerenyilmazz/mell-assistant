import { Body, Controller, Headers, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { SCHEMA_VERSION, SendMessageRequest, type StreamEvent, formatSse } from '@mell/contracts';
import type { FastifyReply } from 'fastify';
import type { Logger } from 'pino';
import { ApiError } from '../../common/api-error.js';
import { UUID, requireIdempotencyKey } from '../../common/idempotency.js';
import { LOGGER } from '../../common/tokens.js';
import { describeError } from '../../security/api/problem.filter.js';
import { ActiveTurns, type TurnRunner } from '../application/turn-runner.js';
import type { TurnEvent } from '../application/turn-orchestrator.js';
import { ACTIVE_TURNS, TURN_RUNNER } from '../tokens.js';

const HEARTBEAT_MS = 15_000;

function toStreamEvent(event: TurnEvent, correlationId: string): StreamEvent {
  const base = { turnId: event.turnId, correlationId, schemaVersion: SCHEMA_VERSION } as const;
  switch (event.type) {
    case 'turn.started':
      return { event: 'turn.started', data: { ...base, model: event.model } };
    case 'context.ready':
      return {
        event: 'context.ready',
        data: { ...base, memoryIds: [...event.memoryIds], tainted: event.tainted },
      };
    case 'memory.saved':
      return {
        event: 'memory.saved',
        data: {
          ...base,
          entryId: event.entryId,
          content: event.content,
          confirmed: event.confirmed,
        },
      };
    case 'memory.refused':
      return { event: 'memory.refused', data: { ...base, reason: event.reason } };
    case 'memory.forget_proposed':
      return {
        event: 'memory.forget_proposed',
        data: { ...base, entries: event.entries.map((e) => ({ id: e.id, content: e.content })) },
      };
    case 'delta':
      return { event: 'message.delta', data: { ...base, text: event.text } };
    case 'tool.proposed':
      return { event: 'tool.proposed', data: { ...base, callId: event.callId, tool: event.tool } };
    case 'tool.completed':
      return {
        event: 'tool.completed',
        data: {
          ...base,
          callId: event.callId,
          tool: event.tool,
          status: event.status,
          tainted: event.tainted,
        },
      };
    case 'approval.required':
      return {
        event: 'approval.required',
        data: {
          ...base,
          callId: event.callId,
          tool: event.tool,
          approvalId: event.approvalId,
          expiresAt: event.expiresAt,
        },
      };
    case 'turn.completed':
      return {
        event: 'turn.completed',
        data: {
          ...base,
          usage: event.usage,
          durationMs: event.durationMs,
          replayed: event.replayed,
        },
      };
    case 'turn.cancelled':
      return { event: 'turn.cancelled', data: base };
  }
}

@Controller('api')
export class ConversationController {
  constructor(
    @Inject(TURN_RUNNER) private readonly runner: TurnRunner,
    @Inject(ACTIVE_TURNS) private readonly active: ActiveTurns,
    @Inject(LOGGER) private readonly log: Logger,
  ) {}

  /** Streams the turn as server-sent events. Errors before the first event are ordinary problem responses. */
  @Post('conversations/:id/messages')
  async send(
    @Param('id') conversationId: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    if (!UUID.test(conversationId)) throw new ApiError(404, 'NOT_FOUND');
    const key = requireIdempotencyKey(idempotencyKey);
    const parsed = SendMessageRequest.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(
        400,
        'VALIDATION_FAILED',
        'Request body is invalid.',
        parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      );
    }
    const correlationId = String(reply.getHeader('x-correlation-id') ?? 'unknown');
    const abort = new AbortController();
    const stream = this.runner.run(
      {
        conversationId,
        content: parsed.data.content,
        idempotencyKey: key,
        correlationId,
        ...(parsed.data.approvalId === undefined ? {} : { approvalId: parsed.data.approvalId }),
      },
      abort.signal,
    );

    // The first event proves intake succeeded; anything thrown before it is a normal error response.
    const first = await stream.next();
    if (first.done === true) return;

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
      'x-correlation-id': correlationId,
    });
    // A closed connection cancels the turn instead of leaving it running.
    raw.on('close', () => {
      if (!raw.writableEnded) abort.abort(new Error('client disconnected'));
    });

    let seq = 0;
    let turnId = first.value.turnId;
    const write = (event: StreamEvent): void => {
      if (!raw.destroyed) raw.write(formatSse(++seq, event));
    };
    const heartbeat = setInterval(() => {
      write({ event: 'heartbeat', data: { turnId, correlationId, schemaVersion: SCHEMA_VERSION } });
    }, HEARTBEAT_MS);

    this.active.register(turnId, abort);
    try {
      write(toStreamEvent(first.value, correlationId));
      for await (const event of stream) {
        turnId = event.turnId;
        write(toStreamEvent(event, correlationId));
      }
    } catch (error) {
      write({
        event: 'turn.failed',
        data: {
          turnId,
          correlationId,
          schemaVersion: SCHEMA_VERSION,
          problem: describeError(error, correlationId, this.log),
        },
      });
    } finally {
      clearInterval(heartbeat);
      this.active.unregister(turnId);
      raw.end();
    }
  }

  @Post('turns/:id/cancellation')
  @HttpCode(202)
  cancel(
    @Param('id') turnId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): { status: 'cancelling' } {
    requireIdempotencyKey(idempotencyKey);
    if (!this.active.cancel(turnId)) throw new ApiError(409, 'TURN_NOT_CANCELLABLE');
    return { status: 'cancelling' };
  }
}
