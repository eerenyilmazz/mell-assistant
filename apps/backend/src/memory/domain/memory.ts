import type {
  CreateMemoryEntryRequest,
  CreateMemoryScopeRequest,
  MemoryEntryResponse,
  MemoryScopeResponse,
} from '@mell/contracts';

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
  create(input: CreateMemoryEntryRequest): Promise<MemoryEntryResponse | undefined>;
  /** Writes a new entry and marks the old one superseded. Undefined: not found or not current. */
  supersede(id: string, content: string): Promise<MemoryEntryResponse | undefined>;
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
