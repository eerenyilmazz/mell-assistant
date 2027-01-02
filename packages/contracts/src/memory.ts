import { z } from 'zod';

export const MemoryType = z.enum(['semantic', 'preference', 'project', 'episodic', 'procedural']);
export type MemoryType = z.infer<typeof MemoryType>;

export const MemoryScopeResponse = z.object({
  id: z.uuid(),
  profileId: z.uuid(),
  name: z.string(),
  createdAt: z.string(),
});
export type MemoryScopeResponse = z.infer<typeof MemoryScopeResponse>;

export const CreateMemoryScopeRequest = z.object({
  profileId: z.uuid(),
  name: z.string().trim().min(1).max(80),
});
export type CreateMemoryScopeRequest = z.infer<typeof CreateMemoryScopeRequest>;

/** `scopeId` null is the global scope. */
export const MemoryEntryResponse = z.object({
  id: z.uuid(),
  profileId: z.uuid(),
  scopeId: z.uuid().nullable(),
  memoryType: MemoryType,
  content: z.string(),
  sensitivity: z.enum(['normal', 'sensitive']),
  /** False for a candidate waiting for review (PLAN 10.3). */
  confirmed: z.boolean(),
  /** The entry came from a turn that had read untrusted content. */
  originTainted: z.boolean(),
  validFrom: z.string(),
  validUntil: z.string().nullable(),
  supersededBy: z.uuid().nullable(),
  createdAt: z.string(),
});
export type MemoryEntryResponse = z.infer<typeof MemoryEntryResponse>;

/** An explicit write by the user (PLAN 10.3): the entry is confirmed. */
export const CreateMemoryEntryRequest = z.object({
  profileId: z.uuid(),
  scopeId: z.uuid().nullable().default(null),
  memoryType: MemoryType,
  content: z.string().trim().min(1).max(2000),
  sensitivity: z.enum(['normal', 'sensitive']).default('normal'),
});
export type CreateMemoryEntryRequest = z.infer<typeof CreateMemoryEntryRequest>;

/** One entry in a full export, with its scope name and sources (PLAN 10.5). */
export const MemoryExportEntry = MemoryEntryResponse.extend({
  scopeName: z.string().nullable(),
  sources: z.array(
    z.object({ type: z.string(), ref: z.string().nullable(), createdAt: z.string() }),
  ),
});
export type MemoryExportEntry = z.infer<typeof MemoryExportEntry>;

export const MemoryExportResponse = z.object({
  filename: z.string(),
  mediaType: z.enum(['application/json', 'text/markdown']),
  content: z.string(),
});
export type MemoryExportResponse = z.infer<typeof MemoryExportResponse>;

export const SupersedeMemoryEntryRequest = z.object({
  content: z.string().trim().min(1).max(2000),
});
export type SupersedeMemoryEntryRequest = z.infer<typeof SupersedeMemoryEntryRequest>;
