import { z } from 'zod';

export const MemoryType = z.enum(['semantic', 'preference', 'project']);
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

export const SupersedeMemoryEntryRequest = z.object({
  content: z.string().trim().min(1).max(2000),
});
export type SupersedeMemoryEntryRequest = z.infer<typeof SupersedeMemoryEntryRequest>;
