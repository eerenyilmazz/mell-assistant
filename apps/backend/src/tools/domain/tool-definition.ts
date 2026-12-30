import { createHash } from 'node:crypto';

/** What an MCP server says about a tool; every field the model or user sees is hashed. */
export interface ToolDefinition {
  readonly name: string;
  readonly description?: string | undefined;
  readonly inputSchema?: unknown;
  readonly outputSchema?: unknown;
  readonly annotations?: unknown;
}

export type ToolStatus = 'pending' | 'active' | 'disabled' | 'revoked';

export interface StoredTool {
  readonly id: string;
  readonly name: string;
  readonly status: ToolStatus;
  /** The approved hash; null until the first approval. */
  readonly definitionHash: string | null;
}

/** JSON with object keys sorted at every level, so the hash does not depend on key order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function definitionHash(def: ToolDefinition): string {
  const { name, description, inputSchema, outputSchema, annotations } = def;
  return createHash('sha256')
    .update(canonicalJson({ name, description, inputSchema, outputSchema, annotations }))
    .digest('hex');
}

/**
 * PLAN 9.6 state machine on reconnect: a new tool waits for approval; an approved tool stays
 * active only while its hash is unchanged; a changed one is disabled; revoked stays revoked.
 */
export function nextStatus(stored: StoredTool | undefined, discoveredHash: string): ToolStatus {
  if (stored === undefined) return 'pending';
  if (stored.status === 'revoked') return 'revoked';
  if (stored.definitionHash === null) return 'pending';
  if (stored.definitionHash !== discoveredHash) return 'disabled';
  return stored.status === 'disabled' ? 'disabled' : 'active';
}
