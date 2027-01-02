import { delimiter } from 'node:path';
import { assertSeparate } from './separate-paths.js';

/** The setting that lists each profile's folders (ADR 0019); any other profile has none. */
const SETTINGS: Readonly<Record<string, string>> = {
  personal: 'MELL_FS_ROOTS',
  work: 'MELL_FS_ROOTS_WORK',
};

/**
 * The allowed folders per profile name. Two profiles sharing a folder, or one holding the other's,
 * would let files cross profiles, so an overlap is a startup error. `resolve` gives the real path,
 * so a symlink does not hide an overlap.
 */
export function foldersByProfile(
  env: Readonly<Record<string, string | undefined>>,
  resolve: (path: string) => string,
): Map<string, string[]> {
  const folders = new Map(
    Object.entries(SETTINGS).map(([profile, setting]) => [
      profile,
      (env[setting] ?? '').split(delimiter).filter((p) => p !== ''),
    ]),
  );
  assertSeparate(
    [...folders].flatMap(([profile, paths]) =>
      paths.map((path) => ({
        profile,
        setting: SETTINGS[profile] ?? '',
        real: resolve(path),
      })),
    ),
  );
  return folders;
}
