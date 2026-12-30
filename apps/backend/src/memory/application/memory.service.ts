import type {
  CreateMemoryEntryRequest,
  CreateMemoryScopeRequest,
  MemoryEntryResponse,
  MemoryScopeResponse,
} from '@mell/contracts';
import type { ActivityLog } from '../../activity/domain/activity.js';
import { ApiError } from '../../common/api-error.js';
import { memoryWriteMode, type TurnState } from '../../policy/domain/permission-engine.js';
import { fuseRanks, isPolicyLike, withinBudget, type MemoryRepository } from '../domain/memory.js';

export interface MemoryApi {
  scopes(profileId: string): Promise<MemoryScopeResponse[]>;
  createScope(input: CreateMemoryScopeRequest): Promise<MemoryScopeResponse>;
  entries(profileId: string, scopeId: string | undefined): Promise<MemoryEntryResponse[]>;
  create(input: CreateMemoryEntryRequest): Promise<MemoryEntryResponse>;
  supersede(id: string, content: string): Promise<MemoryEntryResponse>;
  remove(id: string): Promise<void>;
  search(
    profileId: string,
    scopeId: string | undefined,
    query: string,
  ): Promise<MemoryEntryResponse[]>;
}

/** Optional semantic retriever; absent until the embedding model is chosen (spike S4). */
export interface VectorRetriever {
  search(
    profileId: string,
    scopeId: string | undefined,
    query: string,
    limit: number,
  ): Promise<MemoryEntryResponse[]>;
}

const TOP = 20;
const MEMORY_TOKEN_BUDGET = 1000;

const notStorable = (): ApiError =>
  new ApiError(
    422,
    'VALIDATION_FAILED',
    'Instructions about Mell itself are not stored as memory; use the persona settings.',
    [{ field: 'content', message: 'policy or persona instruction' }],
  );

export class MemoryService implements MemoryApi {
  constructor(
    private readonly repo: MemoryRepository,
    private readonly vector?: VectorRetriever,
    private readonly activity?: ActivityLog,
  ) {}

  scopes(profileId: string): Promise<MemoryScopeResponse[]> {
    return this.repo.scopes(profileId);
  }

  async createScope(input: CreateMemoryScopeRequest): Promise<MemoryScopeResponse> {
    const scope = await this.repo.createScope(input);
    if (scope === 'duplicate') {
      throw new ApiError(409, 'VERSION_CONFLICT', 'A scope with this name exists.');
    }
    if (scope === undefined) throw new ApiError(404, 'NOT_FOUND', 'Unknown profile.');
    return scope;
  }

  entries(profileId: string, scopeId: string | undefined): Promise<MemoryEntryResponse[]> {
    return this.repo.entries(profileId, scopeId);
  }

  async create(input: CreateMemoryEntryRequest): Promise<MemoryEntryResponse> {
    if (isPolicyLike(input.content)) throw notStorable();
    const entry = await this.repo.create(input);
    if (entry === undefined) throw new ApiError(404, 'NOT_FOUND', 'Unknown profile or scope.');
    await this.activity?.record('memory.add', {
      entryId: entry.id,
      memoryType: entry.memoryType,
      confirmed: true,
    });
    return entry;
  }

  /**
   * A memory write proposed during a turn ("remember that ..."). In a tainted turn it is stored
   * only as an unconfirmed candidate with origin_tainted, never used as a fact (SEC-02).
   */
  async proposeFromTurn(
    input: CreateMemoryEntryRequest,
    turn: Readonly<TurnState>,
    messageId: string,
  ): Promise<MemoryEntryResponse> {
    if (isPolicyLike(input.content)) throw notStorable();
    const entry = await this.repo.create(input, {
      confirmed: memoryWriteMode(turn) === 'confirmed',
      tainted: turn.tainted,
      sourceType: 'message',
      sourceRef: messageId,
    });
    if (entry === undefined) throw new ApiError(404, 'NOT_FOUND', 'Unknown profile or scope.');
    await this.activity?.record('memory.add', {
      entryId: entry.id,
      memoryType: entry.memoryType,
      confirmed: !turn.tainted,
    });
    return entry;
  }

  async supersede(id: string, content: string): Promise<MemoryEntryResponse> {
    if (isPolicyLike(content)) throw notStorable();
    const entry = await this.repo.supersede(id, content);
    if (entry === undefined) throw new ApiError(404, 'NOT_FOUND', 'No current entry with this id.');
    await this.activity?.record('memory.supersede', { entryId: entry.id, previousId: id });
    return entry;
  }

  /** Hybrid retrieval: Turkish full-text plus, when configured, vectors; fused by RRF, then budgeted. */
  async search(
    profileId: string,
    scopeId: string | undefined,
    query: string,
  ): Promise<MemoryEntryResponse[]> {
    const lists = [await this.repo.searchText(profileId, scopeId, query, TOP)];
    if (this.vector !== undefined)
      lists.push(await this.vector.search(profileId, scopeId, query, TOP));
    return withinBudget(fuseRanks(lists), MEMORY_TOKEN_BUDGET);
  }

  async remove(id: string): Promise<void> {
    if (!(await this.repo.remove(id))) throw new ApiError(404, 'NOT_FOUND', 'No such entry.');
    await this.activity?.record('memory.delete', { entryId: id });
  }
}
