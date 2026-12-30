import type { ToolResponse } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { decide, taintAfter, type TurnState } from '../../policy/domain/permission-engine.js';
import { definitionHash, nextStatus, type ToolDefinition } from '../domain/tool-definition.js';
import type { ToolRepository } from '../domain/tool-repository.js';

/** A connected MCP server, as the catalog sees it. */
export interface ToolServer {
  listDefinitions(): Promise<ToolDefinition[]>;
  call(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<unknown>;
}

export interface ToolsApi {
  list(): Promise<ToolResponse[]>;
  approve(id: string, hash: string): Promise<ToolResponse>;
}

/** MCP client integration and definition pinning (PLAN 9.6, SEC-06). */
export class ToolCatalog implements ToolsApi {
  /** Hash of each tool as offered in the current session, by name. */
  private offered = new Map<string, string>();
  private deviceId: string | undefined;

  constructor(
    private readonly repo: ToolRepository,
    private readonly server?: ToolServer,
    private readonly deviceName = 'host',
  ) {}

  /** On every (re)connect: hash what the server offers and move each tool through 9.6. */
  async sync(): Promise<void> {
    if (this.server === undefined) return;
    const deviceId = await this.repo.ensureDevice(this.deviceName);
    const stored = new Map((await this.repo.stored(deviceId)).map((t) => [t.name, t]));
    const offered = new Map<string, string>();
    for (const def of await this.server.listDefinitions()) {
      const hash = definitionHash(def);
      offered.set(def.name, hash);
      await this.repo.record(deviceId, def, hash, nextStatus(stored.get(def.name), hash));
    }
    this.offered = offered;
    this.deviceId = deviceId;
  }

  list(): Promise<ToolResponse[]> {
    return this.repo.list();
  }

  async approve(id: string, hash: string): Promise<ToolResponse> {
    const tool = await this.repo.approve(id, hash);
    if (tool !== undefined) return tool;
    if (!(await this.repo.exists(id))) throw new ApiError(404, 'NOT_FOUND', 'No such tool.');
    throw new ApiError(
      409,
      'APPROVAL_BINDING_MISMATCH',
      'The definition changed since it was shown; review it again.',
    );
  }

  /**
   * Calls a tool only when its approved hash equals the hash offered in this session and the
   * Permission Engine allows it for this turn. Anything else is refused before the server sees it.
   * The result taints the turn unless the tool is structured-only (PLAN 9.3).
   */
  async call(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    turn: TurnState,
  ): Promise<unknown> {
    if (this.server === undefined || this.deviceId === undefined) {
      throw new ApiError(403, 'POLICY_DENIED', 'No tool server is connected.');
    }
    const offeredHash = this.offered.get(name);
    const stored = (await this.repo.stored(this.deviceId)).find((t) => t.name === name);
    if (
      offeredHash === undefined ||
      stored?.status !== 'active' ||
      stored.definitionHash !== offeredHash
    ) {
      throw new ApiError(403, 'POLICY_DENIED', `Tool ${name} is not approved.`);
    }
    const decision = decide(name, args, turn);
    if (decision.kind !== 'allow') {
      // 'ask' becomes an approval request in P2-05; until then it is refused, never run.
      throw new ApiError(403, 'POLICY_DENIED', `${name}: ${decision.reason}.`);
    }
    const result = await this.server.call(name, args, signal);
    taintAfter(name, turn);
    return result;
  }
}
