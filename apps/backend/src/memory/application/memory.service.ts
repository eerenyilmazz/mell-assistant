import type {
  CreateMemoryEntryRequest,
  CreateMemoryScopeRequest,
  MemoryEntryResponse,
  MemoryScopeResponse,
} from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { isPolicyLike, type MemoryRepository } from '../domain/memory.js';

export interface MemoryApi {
  scopes(profileId: string): Promise<MemoryScopeResponse[]>;
  createScope(input: CreateMemoryScopeRequest): Promise<MemoryScopeResponse>;
  entries(profileId: string, scopeId: string | undefined): Promise<MemoryEntryResponse[]>;
  create(input: CreateMemoryEntryRequest): Promise<MemoryEntryResponse>;
  supersede(id: string, content: string): Promise<MemoryEntryResponse>;
  remove(id: string): Promise<void>;
}

const notStorable = (): ApiError =>
  new ApiError(
    422,
    'VALIDATION_FAILED',
    'Instructions about Mell itself are not stored as memory; use the persona settings.',
    [{ field: 'content', message: 'policy or persona instruction' }],
  );

export class MemoryService implements MemoryApi {
  constructor(private readonly repo: MemoryRepository) {}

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
    return entry;
  }

  async supersede(id: string, content: string): Promise<MemoryEntryResponse> {
    if (isPolicyLike(content)) throw notStorable();
    const entry = await this.repo.supersede(id, content);
    if (entry === undefined) throw new ApiError(404, 'NOT_FOUND', 'No current entry with this id.');
    return entry;
  }

  async remove(id: string): Promise<void> {
    if (!(await this.repo.remove(id))) throw new ApiError(404, 'NOT_FOUND', 'No such entry.');
  }
}
