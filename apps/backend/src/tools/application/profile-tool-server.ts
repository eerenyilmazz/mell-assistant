import type { ToolServerStatusResponse } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { definitionHash, type ToolDefinition } from '../domain/tool-definition.js';
import { combinedStatus } from './combined-status.js';
import type { ToolCallMeta, ToolServer } from './tool-catalog.js';

/**
 * One server per profile, seen as one by the catalog (ADR 0019). All run the same program with
 * different folders, so they must offer identical definitions: a pinned hash then holds for every
 * profile. A call goes to its own profile's server only; without a known profile it is refused.
 */
export class ProfileToolServer implements ToolServer {
  constructor(private readonly servers: ReadonlyMap<string, ToolServer>) {}

  status(): ToolServerStatusResponse | undefined {
    return combinedStatus([...this.servers.values()]);
  }

  async listDefinitions(): Promise<ToolDefinition[]> {
    let first: { defs: ToolDefinition[]; hashes: string } | undefined;
    for (const server of this.servers.values()) {
      let defs: ToolDefinition[];
      try {
        defs = await server.listDefinitions();
      } catch (error) {
        // Restarting: its calls fail until it is back; the others stay usable.
        if (error instanceof ApiError && error.code === 'NOT_READY') continue;
        throw error;
      }
      const hashes = defs.map(definitionHash).sort().join();
      first ??= { defs, hashes };
      if (hashes !== first.hashes) throw new Error('Profiles offer different tool definitions');
    }
    if (first === undefined) {
      throw new ApiError(503, 'NOT_READY', 'The tool server is restarting; try again shortly.');
    }
    return first.defs;
  }

  async call(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    profileId?: string,
    meta?: ToolCallMeta,
  ): Promise<unknown> {
    const server = profileId === undefined ? undefined : this.servers.get(profileId);
    if (server === undefined) {
      throw new ApiError(403, 'POLICY_DENIED', `${name}: no profile to run it in.`);
    }
    return server.call(name, args, signal, profileId, meta);
  }
}
