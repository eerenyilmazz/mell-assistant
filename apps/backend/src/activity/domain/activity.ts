import type { ActivityResponse } from '@mell/contracts';

/** Event types and the only payload keys each may carry (observability.md: content-free). */
export const EVENT_KEYS = {
  'tool.call': ['tool', 'class', 'decision', 'outcome', 'tainted'],
  'tool.definition': ['tool', 'status', 'hash'],
  'approval.created': ['approvalId', 'tool', 'class', 'tainted'],
  'approval.decided': ['approvalId', 'decision', 'decideMs'],
  'approval.consumed': ['approvalId'],
  'approval.binding_mismatch': ['approvalId', 'fields'],
  'memory.add': ['entryId', 'memoryType', 'confirmed'],
  'memory.supersede': ['entryId', 'previousId'],
  'memory.delete': ['entryId'],
  'memory.confirm': ['entryId'],
  'memory.export': ['format', 'entries'],
  'pack.state': ['pack', 'enabled', 'preApproved'],
  'voice.transcribed': ['words', 'durationMs', 'corrected'],
} as const;

export type EventType = keyof typeof EVENT_KEYS;
export type Scalar = string | number | boolean | null;
export type Payload = Record<string, Scalar | readonly string[]>;

// Ids, hashes, tool names, classes and enum words. No spaces, so no sentence, path with spaces,
// file name or fact can pass; long values are rejected as well.
const SAFE = /^[A-Za-z0-9_.:-]{1,80}$/;

export class ContentInActivityError extends Error {
  constructor(key: string) {
    super(`activity payload field "${key}" is not allowed or not content-free`);
  }
}

/** Throws unless every key is allowed for the type and every string is an identifier. */
export function assertContentFree(type: EventType, payload: Payload): void {
  const allowed: readonly string[] = EVENT_KEYS[type];
  for (const [key, value] of Object.entries(payload)) {
    if (!allowed.includes(key)) throw new ContentInActivityError(key);
    const strings: readonly unknown[] = Array.isArray(value)
      ? value
      : typeof value === 'string'
        ? [value]
        : [];
    if (strings.some((s) => typeof s !== 'string' || !SAFE.test(s))) {
      throw new ContentInActivityError(key);
    }
  }
}

export interface ActivityLog {
  record(type: EventType, payload: Payload, correlationId?: string): Promise<void>;
  list(limit: number, type?: string): Promise<ActivityResponse[]>;
}
