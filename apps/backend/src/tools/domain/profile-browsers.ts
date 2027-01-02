import { join } from 'node:path';
import { assertSeparate } from './separate-paths.js';

/** Each profile's settings (ADR 0015, 0019); `personal` keeps the names it had before. */
const SETTINGS = [
  { profile: 'personal', sites: 'MELL_BROWSER_SITES', dir: 'MELL_BROWSER_PROFILE_DIR' },
  { profile: 'work', sites: 'MELL_BROWSER_SITES_WORK', dir: 'MELL_BROWSER_PROFILE_DIR_WORK' },
] as const;

export interface ProfileBrowser {
  /** Comma separated, as the browser server reads it; empty opens nothing. */
  readonly sites: string;
  /** The Chromium profile directory: its cookies and signed-in sessions. */
  readonly dir: string;
}

/**
 * Site list and Chromium directory per profile name. Both profiles may list the same site, but a
 * shared directory would share its signed-in sessions, so that is a startup error.
 */
export function browsersByProfile(
  env: Readonly<Record<string, string | undefined>>,
  baseDir: string,
  resolve: (path: string) => string,
): Map<string, ProfileBrowser> {
  const browsers = SETTINGS.map((s) => ({
    profile: s.profile,
    setting: s.dir,
    sites: env[s.sites] ?? '',
    // An empty value counts as unset.
    dir: env[s.dir] || join(baseDir, s.profile),
  }));
  assertSeparate(browsers.map((b) => ({ ...b, real: resolve(b.dir) })));
  return new Map(browsers.map(({ profile, sites, dir }) => [profile, { sites, dir }]));
}
