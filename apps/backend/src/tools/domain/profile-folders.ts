import { delimiter, isAbsolute, relative, sep } from 'node:path';

/** The setting that lists each profile's folders (ADR 0019); any other profile has none. */
const SETTINGS: Readonly<Record<string, string>> = {
  personal: 'MELL_FS_ROOTS',
  work: 'MELL_FS_ROOTS_WORK',
};

const inside = (parent: string, path: string): boolean => {
  const r = relative(parent, path);
  return r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r);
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
  const all = [...folders].flatMap(([profile, paths]) =>
    paths.map((path) => ({ profile, real: resolve(path) })),
  );
  for (const a of all) {
    const b = all.find((o) => o.profile !== a.profile && inside(a.real, o.real));
    if (b !== undefined) {
      throw new Error(
        `The ${a.profile} and ${b.profile} profiles share a folder: ${SETTINGS[a.profile] ?? ''} and ${SETTINGS[b.profile] ?? ''} must not overlap.`,
      );
    }
  }
  return folders;
}
