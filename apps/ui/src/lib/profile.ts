import type { Profile } from '@mell/contracts';

const KEY = 'mell.profile';

/**
 * The active profile (ADR 0019): switching is an explicit user action, remembered in this
 * browser only. Storage may be unavailable (private window); then `personal` is used.
 */
export function storedProfileName(): string {
  try {
    return localStorage.getItem(KEY) ?? 'personal';
  } catch {
    return 'personal';
  }
}

export function storeProfileName(name: string): void {
  try {
    localStorage.setItem(KEY, name);
  } catch {
    // The choice then lasts for this page only.
  }
}

/** The profile to use: the stored one if it exists, else `personal`, else the first. */
export function pickProfile(profiles: readonly Profile[], name: string): Profile | undefined {
  return (
    profiles.find((p) => p.name === name) ??
    profiles.find((p) => p.name === 'personal') ??
    profiles[0]
  );
}
