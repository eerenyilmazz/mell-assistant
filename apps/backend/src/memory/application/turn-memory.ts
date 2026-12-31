import { CreateMemoryEntryRequest } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import type { TurnMemoryPort } from '../../conversation/domain/turn.js';
import type { MemoryService } from './memory.service.js';

/** Adapts the memory module to the port the turn pipeline uses. */
export function turnMemory(memory: MemoryService): TurnMemoryPort {
  return {
    async recall(profileId, scopeId, query) {
      const hits = await memory.search(profileId, scopeId ?? undefined, query);
      return hits.map((h) => ({
        id: h.id,
        content: h.content,
        sensitive: h.sensitivity === 'sensitive',
      }));
    },
    async remember({ profileId, scopeId, content, tainted, messageId }) {
      const parsed = CreateMemoryEntryRequest.shape.content.safeParse(content);
      if (!parsed.success) {
        throw new ApiError(422, 'VALIDATION_FAILED', 'A memory entry is 1 to 2000 characters.');
      }
      const entry = await memory.proposeFromTurn(
        { profileId, scopeId, memoryType: 'semantic', content, sensitivity: 'normal' },
        { tainted, preApproved: new Set() },
        messageId,
      );
      return { id: entry.id, confirmed: entry.confirmed };
    },
  };
}
