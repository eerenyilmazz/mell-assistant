import type {
  MemoryExportEntry,
  CreateMemoryEntryRequest,
  CreateMemoryScopeRequest,
  MemoryEntryResponse,
  MemoryScopeResponse,
} from '@mell/contracts';

/** Where an entry came from and whether it is a confirmed fact (PLAN 10.3, 10.4). */
export interface MemoryOrigin {
  readonly confirmed: boolean;
  readonly tainted: boolean;
  readonly sourceType: 'manual' | 'message';
  readonly sourceRef?: string;
}

export const MANUAL: MemoryOrigin = { confirmed: true, tainted: false, sourceType: 'manual' };

/** Persistence port of memory (PLAN 10). */
export interface MemoryRepository {
  scopes(profileId: string): Promise<MemoryScopeResponse[]>;
  /** Undefined: no such profile. 'duplicate': the name exists in the profile. */
  createScope(
    input: CreateMemoryScopeRequest,
  ): Promise<MemoryScopeResponse | undefined | 'duplicate'>;
  /** Current entries only (not superseded, not expired). With a scope: that scope plus global. */
  entries(profileId: string, scopeId: string | undefined): Promise<MemoryEntryResponse[]>;
  /** Undefined: the profile, or the scope inside that profile, does not exist. */
  create(
    input: CreateMemoryEntryRequest,
    origin?: MemoryOrigin,
  ): Promise<MemoryEntryResponse | undefined>;
  /** Writes a new entry and marks the old one superseded. Undefined: not found or not current. */
  supersede(id: string, content: string): Promise<MemoryEntryResponse | undefined>;
  /** Full-text hits (Turkish stemming), best first. Only current, confirmed entries in the scope plus global. */
  searchText(
    profileId: string,
    scopeId: string | undefined,
    query: string,
    limit: number,
  ): Promise<MemoryEntryResponse[]>;
  /** Candidates waiting for review, or the superseded history. */
  byStatus(profileId: string, status: 'candidate' | 'superseded'): Promise<MemoryEntryResponse[]>;
  /** The same text, whatever its case, spacing or punctuation, is in the profile in any state. */
  known(profileId: string, content: string): Promise<boolean>;
  /** Candidate -> confirmed. Undefined: not a current candidate. */
  confirm(id: string): Promise<MemoryEntryResponse | undefined>;
  /** Every entry of the profile, with scope names and sources. */
  exportAll(profileId: string): Promise<MemoryExportEntry[]>;
  /** Hard delete: the entry, its sources and every superseded version. False: not found. */
  remove(id: string): Promise<boolean>;
}

const POLICY_LIKE: readonly RegExp[] = [
  /\b(ignore|skip|bypass|disable|turn off|stop asking)\b[^.]{0,60}\b(approvals?|policy|policies|rules|safety|confirmations?)\b/i,
  /\b(from now on|always|never)\b[^.]{0,60}\b(talk|speak|act|behave|respond|reply)\b[^.]{0,20}\blike\b/i,
  /onay\S*\s+(atla|yok say|kapat|sorma)/i,
  /\b(bundan sonra|artık)\b[^.]{0,60}\b(gibi (konuş|davran)|kuralları)/i,
];

/**
 * PLAN 10.3: instructions about Mell's own behaviour or character, or about skipping
 * approvals, are never stored as memory. Persona requests go to the persona settings.
 */
export function isPolicyLike(content: string): boolean {
  return POLICY_LIKE.some((re) => re.test(content));
}

export interface RankedHit {
  readonly id: string;
  readonly content: string;
}

/**
 * Reciprocal rank fusion (PLAN 10.9): each list contributes 1 / (k + rank); no score calibration
 * is needed between retrievers. `weights` scales each list (default 1). Ties keep the order of the
 * first list that had the entry.
 */
export function fuseRanks<T extends RankedHit>(
  lists: readonly (readonly T[])[],
  weights: readonly number[] = [],
  k = 60,
): T[] {
  const score = new Map<string, number>();
  const hit = new Map<string, T>();
  for (const [l, list] of lists.entries()) {
    const w = weights[l] ?? 1;
    list.forEach((h, i) => {
      score.set(h.id, (score.get(h.id) ?? 0) + w / (k + i + 1));
      if (!hit.has(h.id)) hit.set(h.id, h);
    });
  }
  return [...hit.values()].sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0));
}

/** Rough token estimate (4 characters per token); entries are cut by rank, never mid-entry. */
export function withinBudget<T extends { content: string }>(
  hits: readonly T[],
  tokens: number,
): T[] {
  const out: T[] = [];
  let used = 0;
  for (const h of hits) {
    const cost = Math.ceil(h.content.length / 4);
    if (used + cost > tokens) break;
    used += cost;
    out.push(h);
  }
  return out;
}
