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

/** Once per animation frame; the timer covers hidden tabs, where frames are paused. */
const nextFrame = (fn: () => void): void => {
  let ran = false;
  const run = (): void => {
    if (ran) return;
    ran = true;
    fn();
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  setTimeout(run, 100);
};

/** What the person should read when a turn fails; the backend never sends internals. */
function explain(problem: { code: string; title: string; detail?: string | undefined }): string {
  if (problem.code === 'INTERNAL') {
    return 'Mell could not finish this answer. Check that the model is running, then retry.';
  }
  return problem.detail ?? problem.title;
}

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
            ex.error = explain(event.data.problem);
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
