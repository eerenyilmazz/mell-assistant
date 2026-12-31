import type { PackResponse } from '@mell/contracts';
import type { ActivityLog } from '../../activity/domain/activity.js';
import { ApiError } from '../../common/api-error.js';
import type { ToolPolicy } from '../../policy/domain/permission-engine.js';
import { definitionHash } from '../../tools/domain/tool-definition.js';
import {
  PackManifest,
  type PackState,
  conflicts,
  policiesOf,
  preApprovedOf,
} from '../domain/pack.js';

export interface PackRepository {
  register(manifest: PackManifest, hash: string): Promise<PackState>;
  list(): Promise<PackState[]>;
  setState(name: string, enabled: boolean, preApproved: boolean): Promise<PackState | undefined>;
}

export interface PacksApi {
  list(): Promise<PackResponse[]>;
  setState(name: string, enabled: boolean, preApproved: boolean): Promise<PackResponse>;
}

const toResponse = (p: PackState): PackResponse => ({
  name: p.manifest.name,
  version: p.manifest.version,
  description: p.manifest.description,
  tools: p.manifest.tools.map((t) => ({
    name: t.name,
    actionClass: t.actionClass,
    structuredOnly: t.structuredOnly,
  })),
  enabled: p.enabled,
  preApproved: p.preApproved,
});

/**
 * Capability packs (PLAN 6.3). Holds the current state in memory so the Permission Engine reads
 * it synchronously on every call; a change takes effect for the next tool call, in the same turn.
 */
export class PackService implements PacksApi {
  private packs: PackState[] = [];

  constructor(
    private readonly repo: PackRepository,
    private readonly activity?: ActivityLog,
  ) {}

  /** At startup: record the manifests Mell ships. An invalid or conflicting one stops startup. */
  async register(manifests: readonly unknown[]): Promise<void> {
    const parsed = manifests.map((m) => PackManifest.parse(m));
    for (const m of parsed) {
      const clash = conflicts(m, parsed);
      if (clash.length > 0)
        throw new Error(`Pack ${m.name} reuses tool names: ${clash.join(', ')}`);
      await this.repo.register(m, definitionHash({ name: m.name, inputSchema: m }));
    }
    this.packs = await this.repo.list();
  }

  /** Policies in force: core tools plus the tools of enabled packs. */
  policies(): Record<string, ToolPolicy> {
    return policiesOf(this.packs);
  }

  preApproved(): Set<string> {
    return preApprovedOf(this.packs);
  }

  async list(): Promise<PackResponse[]> {
    this.packs = await this.repo.list();
    return this.packs.map(toResponse);
  }

  async setState(name: string, enabled: boolean, preApproved: boolean): Promise<PackResponse> {
    const state = await this.repo.setState(name, enabled, preApproved);
    if (state === undefined) throw new ApiError(404, 'NOT_FOUND', 'No such pack.');
    this.packs = await this.repo.list();
    await this.activity?.record('pack.state', {
      pack: name,
      enabled: state.enabled,
      preApproved: state.preApproved,
    });
    return toResponse(state);
  }
}
