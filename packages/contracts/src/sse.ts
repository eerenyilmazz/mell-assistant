import { z } from 'zod';
import { ProblemDetails } from './errors.js';

/** Raised only by a breaking change to an event (docs/api/conventions.md section 7). */
export const SCHEMA_VERSION = 1;

/** `POST /api/conversations/{id}/messages` */
export const SendMessageRequest = z.object({
  content: z.string().min(1).max(32_000),
  /** Run this approved call first; its result goes into the turn's context (PLAN 9.4). */
  approvalId: z.uuid().optional(),
});
export type SendMessageRequest = z.infer<typeof SendMessageRequest>;

const base = z.object({
  turnId: z.string(),
  correlationId: z.string(),
  schemaVersion: z.literal(SCHEMA_VERSION),
});

const usage = z.object({ inputTokens: z.number().int(), outputTokens: z.number().int() });

/** Events of the chat stream. Additive: clients ignore names and fields they do not know. */
export const StreamEvent = z.discriminatedUnion('event', [
  z.object({ event: z.literal('turn.started'), data: base.extend({ model: z.string() }) }),
  z.object({
    event: z.literal('context.ready'),
    data: base.extend({ memoryIds: z.array(z.string()), tainted: z.boolean() }),
  }),
  z.object({
    event: z.literal('memory.saved'),
    data: base.extend({ entryId: z.string(), content: z.string(), confirmed: z.boolean() }),
  }),
  z.object({ event: z.literal('memory.refused'), data: base.extend({ reason: z.string() }) }),
  z.object({
    event: z.literal('memory.forget_proposed'),
    data: base.extend({
      entries: z.array(z.object({ id: z.string(), content: z.string() })),
    }),
  }),
  z.object({ event: z.literal('message.delta'), data: base.extend({ text: z.string() }) }),
  z.object({
    event: z.literal('tool.proposed'),
    data: base.extend({ callId: z.string(), tool: z.string() }),
  }),
  z.object({
    event: z.literal('tool.completed'),
    data: base.extend({
      callId: z.string(),
      tool: z.string(),
      status: z.enum(['ok', 'refused', 'blocked', 'error']),
      tainted: z.boolean(),
    }),
  }),
  z.object({
    event: z.literal('approval.required'),
    data: base.extend({
      callId: z.string(),
      tool: z.string(),
      approvalId: z.string(),
      expiresAt: z.string(),
    }),
  }),
  z.object({
    event: z.literal('turn.completed'),
    data: base.extend({ usage, durationMs: z.number().int(), replayed: z.boolean() }),
  }),
  z.object({ event: z.literal('turn.cancelled'), data: base }),
  z.object({ event: z.literal('turn.failed'), data: base.extend({ problem: ProblemDetails }) }),
  z.object({ event: z.literal('heartbeat'), data: base }),
]);
export type StreamEvent = z.infer<typeof StreamEvent>;

/** Frames one event for `text/event-stream`. `id` is monotonic within a turn. */
export function formatSse(id: number, event: StreamEvent): string {
  return `id: ${String(id)}\nevent: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}
