import type { TurnEvent, TurnInput } from './turn-orchestrator.js';

/** What the HTTP layer needs from the turn pipeline; `TurnOrchestrator` implements it. */
export interface TurnRunner {
  run(input: TurnInput, signal: AbortSignal): AsyncGenerator<TurnEvent>;
}

/** Turns that are streaming right now, so that a cancellation request can reach them. */
export class ActiveTurns {
  private readonly controllers = new Map<string, AbortController>();

  register(turnId: string, controller: AbortController): void {
    this.controllers.set(turnId, controller);
  }

  unregister(turnId: string): void {
    this.controllers.delete(turnId);
  }

  /** Turns streaming right now; an update waits until this is zero (ADR 0027). */
  count(): number {
    return this.controllers.size;
  }

  /** True if the turn was running and has been asked to stop. */
  cancel(turnId: string): boolean {
    const controller = this.controllers.get(turnId);
    if (controller === undefined) return false;
    controller.abort(new Error('cancelled by the user'));
    return true;
  }
}
