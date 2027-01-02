import type { ToolServerStatusResponse } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import type { ToolDefinition } from '../domain/tool-definition.js';
import { combinedStatus } from './combined-status.js';
import type { ToolCallMeta, ToolServer } from './tool-catalog.js';

/**
 * Several first-party MCP servers (device, browser) seen as one by the catalog. Each is
 * supervised on its own; a server that is restarting is left out of the listing, so its tools are
 * not offered until it is back and pinned again. Two servers offering the same tool name is a
 * startup error: a call must never reach the wrong server.
 */
export class CombinedToolServer implements ToolServer {
  private owner = new Map<string, ToolServer>();

  constructor(private readonly servers: readonly ToolServer[]) {}

  status(): ToolServerStatusResponse | undefined {
    return combinedStatus(this.servers);
  }

  async listDefinitions(): Promise<ToolDefinition[]> {
    const owner = new Map<string, ToolServer>();
    const all: ToolDefinition[] = [];
    for (const server of this.servers) {
      let defs: ToolDefinition[];
      try {
        defs = await server.listDefinitions();
      } catch (error) {
        if (error instanceof ApiError && error.code === 'NOT_READY') continue;
        throw error;
      }
      for (const d of defs) {
        if (owner.has(d.name)) throw new Error(`Two tool servers offer ${d.name}`);
        owner.set(d.name, server);
        all.push(d);
      }
    }
    this.owner = owner;
    return all;
  }

  call(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    profileId?: string,
    meta?: ToolCallMeta,
  ): Promise<unknown> {
    const server = this.owner.get(name);
    if (server === undefined) {
      return Promise.reject(
        new ApiError(503, 'NOT_READY', 'The tool server is restarting; try again shortly.'),
      );
    }
    return server.call(name, args, signal, profileId, meta);
  }
}
