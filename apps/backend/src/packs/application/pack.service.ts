import type { PackResponse } from '@mell/contracts';
import type { ActivityLog } from '../../activity/domain/activity.js';
import { ApiError } from '../../common/api-error.js';
import { TOOL_POLICIES, type ToolPolicy } from '../../policy/domain/permission-engine.js';
import { definitionHash } from '../../tools/domain/tool-definition.js';
import {
  PackManifest,
  type PackState,
  conflicts,
  policiesOf,
  preApprovedOf,
} from '../domain/pack.js';

export interface PackRepository {
  register(manifest: PackManifest, hash: string): Promise<void>;
  list(profileId: string): Promise<PackState[]>;
  all(): Promise<Map<string, PackState[]>>;
  setState(
    profileId: string,
    name: string,
    enabled: boolean,
    preApproved: boolean,
  ): Promise<PackState | undefined>;
}

export interface PacksApi {
  list(profileId: string): Promise<PackResponse[]>;
  setState(
    profileId: string,
    name: string,
    enabled: boolean,
    preApproved: boolean,
  ): Promise<PackResponse>;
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
 * Capability packs per profile (PLAN 6.3, ADR 0019). The state is kept in memory so the
 * Permission Engine reads it synchronously on every call; a change takes effect for the next tool
 * call, in the same turn. A call without a profile gets the core tools only (fail closed).
 */
export class PackService implements PacksApi {
  private byProfile = new Map<string, PackState[]>();

  constructor(
    private readonly repo: PackRepository,
    private readonly activity?: ActivityLog,
  ) {}

  /** At startup: record the manifests Mell ships. An invalid or conflicting one stops startup. */
  async register(manifests: readonly unknown[]): Promise<void> {
    const parsed = manifests.map((m) => PackManifest.parse(m));
    for (const m of parsed) {
      const clash = conflicts(m, parsed);
      if (clash.length > 0) {
        throw new Error(`Pack ${m.name} reuses tool names: ${clash.join(', ')}`);
      }
      await this.repo.register(m, definitionHash({ name: m.name, inputSchema: m }));
    }
    this.byProfile = await this.repo.all();
  }

  /** Policies in force for a profile: core tools plus the tools of its enabled packs. */
  policies(profileId?: string): Record<string, ToolPolicy> {
    if (profileId === undefined) return { ...TOOL_POLICIES };
    return policiesOf(this.byProfile.get(profileId) ?? []);
  }

  preApproved(profileId?: string): Set<string> {
    if (profileId === undefined) return new Set();
    return preApprovedOf(this.byProfile.get(profileId) ?? []);
  }

  async list(profileId: string): Promise<PackResponse[]> {
    return (await this.repo.list(profileId)).map(toResponse);
  }

  async setState(
    profileId: string,
    name: string,
    enabled: boolean,
    preApproved: boolean,
  ): Promise<PackResponse> {
    const state = await this.repo.setState(profileId, name, enabled, preApproved);
    if (state === undefined) throw new ApiError(404, 'NOT_FOUND', 'No such pack or profile.');
    this.byProfile = await this.repo.all();
    await this.activity?.record('pack.state', {
      pack: name,
      enabled: state.enabled,
      preApproved: state.preApproved,
    });
    return toResponse(state);
  }
}
