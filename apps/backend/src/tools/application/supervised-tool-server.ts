import { ApiError } from '../../common/api-error.js';
import type { ToolDefinition } from '../domain/tool-definition.js';
import type { ToolCallMeta, ToolServer } from './tool-catalog.js';

/** A connection to one tool server that reports when it closes (a crash or an exit). */
export interface ClosableToolServer extends ToolServer {
  onClose(handler: () => void): void;
  close(): Promise<void>;
}

export interface ToolServerStatus {
  readonly state: 'up' | 'restarting';
  /** Restarts since Mell started. */
  readonly restarts: number;
  /** ISO time of the last change of state. */
  readonly since: string;
}

export interface SupervisorOptions {
  /** Delays between restart attempts, in ms; the last one repeats. */
  readonly backoffMs?: readonly number[];
  /** After each (re)connect, e.g. re-pin the definitions (PLAN 9.6). */
  readonly onUp?: () => Promise<void>;
  readonly onStateChange?: (status: ToolServerStatus) => void;
}

const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * PLAN 15, Phase 3: "an MCP server crash produces a clear status and a restart". While the
 * server is down every call fails at once with NOT_READY instead of hanging; it is restarted with
 * backoff, and its definitions are pinned again before any call is let through.
 */
export class SupervisedToolServer implements ToolServer {
  private current: ClosableToolServer | undefined;
  private status_: ToolServerStatus = {
    state: 'restarting',
    restarts: 0,
    since: new Date().toISOString(),
  };
  /** True once the definitions were pinned again after the last (re)connect. */
  private ready = false;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(
    private readonly connect: () => Promise<ClosableToolServer>,
    private readonly opts: SupervisorOptions = {},
  ) {}

  /** First connection; a failure here is a startup error, as before. */
  async start(): Promise<void> {
    await this.attach(await this.connect(), false);
  }

  status(): ToolServerStatus {
    return this.status_;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer !== undefined) clearTimeout(this.timer);
    const c = this.current;
    this.current = undefined;
    await c?.close().catch(() => undefined);
  }

  listDefinitions(): Promise<ToolDefinition[]> {
    return this.up(false).listDefinitions();
  }

  call(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    profileId?: string,
    meta?: ToolCallMeta,
  ): Promise<unknown> {
    return this.up(true).call(name, args, signal, profileId, meta);
  }

  /** Calls need the definitions pinned again; listing them is what pinning itself does. */
  private up(needReady: boolean): ClosableToolServer {
    if (this.current === undefined || (needReady && !this.ready)) {
      throw new ApiError(503, 'NOT_READY', 'The tool server is restarting; try again shortly.');
    }
    return this.current;
  }

  private async attach(server: ClosableToolServer, restarted: boolean): Promise<void> {
    server.onClose(() => {
      if (this.current === server) this.lost();
    });
    this.current = server;
    this.ready = false;
    try {
      await this.opts.onUp?.();
    } catch (error) {
      this.current = undefined;
      await server.close().catch(() => undefined);
      throw error;
    }
    this.ready = true;
    this.attempt = 0;
    this.set({
      state: 'up',
      restarts: this.status_.restarts + (restarted ? 1 : 0),
      since: new Date().toISOString(),
    });
  }

  private lost(): void {
    this.current = undefined;
    this.ready = false;
    this.set({ ...this.status_, state: 'restarting', since: new Date().toISOString() });
    this.schedule();
  }

  private schedule(): void {
    if (this.stopped) return;
    const delays = this.opts.backoffMs ?? BACKOFF_MS;
    const delay = delays[Math.min(this.attempt, delays.length - 1)] ?? 30_000;
    this.attempt += 1;
    this.timer = setTimeout(() => {
      void this.connect()
        .then((s) => this.attach(s, true))
        .catch(() => {
          this.schedule();
        });
    }, delay);
    this.timer.unref();
  }

  private set(status: ToolServerStatus): void {
    this.status_ = status;
    this.opts.onStateChange?.(status);
  }
}
