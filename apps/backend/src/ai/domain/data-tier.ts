export const DATA_TIERS = ['local', 'no-train', 'may-train', 'unknown'] as const;
export type DataTier = (typeof DATA_TIERS)[number];

export type ContextKind = 'user-text' | 'system' | 'memory' | 'file' | 'tool' | 'web';

/** Where a piece of context came from; set by the code that assembles it, never by the model. */
export interface Provenance {
  readonly kind: ContextKind;
  readonly tainted: boolean;
  readonly sensitive: boolean;
}

export class DataTierViolation extends Error {
  constructor(readonly reason: string) {
    super(`Data tier violation: ${reason}`);
  }
}

/**
 * ADR 0022 and PLAN 7.6: what a provider tier may receive. Returns the reason it may not,
 * or null. Fails closed: `may-train` and `unknown` get only the user's own clean text.
 */
export function tierViolation(
  tier: DataTier,
  profile: string,
  sources: readonly Provenance[],
  workProviderAllowed: boolean,
): string | null {
  if (tier === 'local') return null;
  if (profile === 'work' && !(tier === 'no-train' && workProviderAllowed)) {
    return `work profile data may not go to a ${tier} provider`;
  }
  if (tier === 'no-train') return null;
  for (const s of sources) {
    if (s.kind !== 'user-text') return `${s.kind} content may not go to a ${tier} provider`;
    if (s.tainted) return `tainted content may not go to a ${tier} provider`;
    if (s.sensitive) return `sensitive content may not go to a ${tier} provider`;
  }
  return null;
}
