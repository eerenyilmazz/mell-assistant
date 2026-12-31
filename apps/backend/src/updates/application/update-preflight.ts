import { ApiError } from '../../common/api-error.js';

/** Takes the backup snapshot an update needs first (ADR 0025, 0027). */
export type Snapshot = () => Promise<void>;

export interface PreflightOptions {
  /** How long to wait for running turns to end before refusing. */
  readonly waitMs?: number;
  readonly pollMs?: number;
}

export interface UpdatesApi {
  /** Resolves when no turn runs and a fresh snapshot exists; the shell may then install. */
  preflight(activeTurns: () => number, signal: AbortSignal): Promise<{ snapshotAt: string }>;
}

/**
 * ADR 0027 decision 3: Mell never updates during an active turn or plan, and takes a backup
 * snapshot before installing. Fails closed: without a working snapshot there is no update.
 */
export class UpdatePreflight implements UpdatesApi {
  constructor(
    private readonly snapshot: Snapshot | undefined,
    private readonly opts: PreflightOptions = {},
  ) {}

  async preflight(activeTurns: () => number, signal: AbortSignal): Promise<{ snapshotAt: string }> {
    const snapshot = this.snapshot;
    if (snapshot === undefined) {
      throw new ApiError(
        409,
        'NOT_READY',
        'Backups are not set up, and an update needs a snapshot first (docs/operations/host-setup.md).',
      );
    }
    const end = Date.now() + (this.opts.waitMs ?? 60_000);
    while (activeTurns() > 0) {
      if (Date.now() >= end || signal.aborted) {
        throw new ApiError(409, 'NOT_READY', 'A turn is still running; update when it has ended.');
      }
      await new Promise((r) => setTimeout(r, this.opts.pollMs ?? 500));
    }
    try {
      await snapshot();
    } catch {
      throw new ApiError(
        409,
        'NOT_READY',
        'The backup snapshot failed, so the update was not started.',
      );
    }
    return { snapshotAt: new Date().toISOString() };
  }
}
