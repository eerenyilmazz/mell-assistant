import type { MessageResponse } from '@mell/contracts';
import { ApiProblem, type MellApi } from './api.js';
import { toBlocks, type Block } from './markdown.js';

export interface Exchange {
  key: string;
  question: string;
  answer: string;
  blocks: Block[];
  status: 'streaming' | 'completed' | 'cancelled' | 'failed';
  error?: string;
  model?: string;
  turnId?: string;
  usage?: { inputTokens: number; outputTokens: number };
  durationMs?: number;
  ttftMs?: number;
}

const nextFrame = (fn: () => void): void => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fn);
  else setTimeout(fn, 16);
};

/** State of the open conversation. Tokens are applied once per animation frame (PLAN 16.0 rule 2). */
export class ChatState {
  exchanges = $state<Exchange[]>([]);
  busy = $state(false);

  private controller: AbortController | undefined;

  constructor(private readonly api: MellApi) {}

  /** Replace the thread with stored messages, pairing each question with its answer. */
  load(messages: MessageResponse[]): void {
    const byTurn = new Map<string, Exchange>();
    for (const m of messages) {
      const ex = byTurn.get(m.turnId) ?? {
        key: m.turnId,
        question: '',
        answer: '',
        blocks: [],
        status: 'completed' as const,
        turnId: m.turnId,
      };
      if (m.role === 'user') ex.question = m.content;
      if (m.role === 'assistant') {
        ex.answer = m.content;
        ex.blocks = toBlocks(m.content);
      }
      byTurn.set(m.turnId, ex);
    }
    this.exchanges = [...byTurn.values()];
  }

  clear(): void {
    this.exchanges = [];
  }

  async send(conversationId: string, text: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.exchanges.push({
      key: crypto.randomUUID(),
      question: text,
      answer: '',
      blocks: [],
      status: 'streaming',
    });
    // Work on the reactive proxy, not the plain object that was pushed.
    const ex = this.exchanges[this.exchanges.length - 1];
    if (ex === undefined) return;
    const controller = new AbortController();
    this.controller = controller;
    const startedAt = performance.now();

    let pending = '';
    let scheduled = false;
    const flush = (): void => {
      scheduled = false;
      if (pending === '') return;
      ex.answer += pending;
      pending = '';
      ex.blocks = toBlocks(ex.answer, ex.blocks);
    };

    try {
      for await (const event of this.api.send(conversationId, text, controller.signal)) {
        switch (event.event) {
          case 'turn.started':
            ex.turnId = event.data.turnId;
            ex.model = event.data.model;
            break;
          case 'message.delta':
            ex.ttftMs ??= Math.round(performance.now() - startedAt);
            pending += event.data.text;
            if (!scheduled) {
              scheduled = true;
              nextFrame(flush);
            }
            break;
          case 'turn.completed':
            flush();
            ex.status = 'completed';
            ex.usage = event.data.usage;
            ex.durationMs = event.data.durationMs;
            break;
          case 'turn.cancelled':
            flush();
            ex.status = 'cancelled';
            break;
          case 'turn.failed':
            flush();
            ex.status = 'failed';
            ex.error = event.data.problem.detail ?? event.data.problem.title;
            break;
          case 'heartbeat':
            break;
        }
      }
      if (ex.status === 'streaming') ex.status = controller.signal.aborted ? 'cancelled' : 'failed';
    } catch (error) {
      flush();
      if (controller.signal.aborted) ex.status = 'cancelled';
      else {
        ex.status = 'failed';
        ex.error =
          error instanceof ApiProblem
            ? (error.problem?.detail ?? error.message)
            : 'Connection lost.';
      }
    } finally {
      this.busy = false;
      this.controller = undefined;
    }
  }

  /** Asks the backend to stop the turn, then closes the stream. */
  async stop(): Promise<void> {
    const turn = this.exchanges[this.exchanges.length - 1];
    if (turn?.turnId !== undefined) await this.api.cancel(turn.turnId).catch(() => undefined);
    this.controller?.abort();
  }
}
