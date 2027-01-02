import { isAbsolute, relative, sep } from 'node:path';

export interface ProfilePath {
  readonly profile: string;
  /** The setting the path comes from, for the message. */
  readonly setting: string;
  /** The real path, so a symlink does not hide an overlap. */
  readonly real: string;
}

const inside = (parent: string, path: string): boolean => {
  const r = relative(parent, path);
  return r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r);
};

/** Two profiles sharing a path, or one holding the other's, would cross profiles (ADR 0019). */
export function assertSeparate(paths: readonly ProfilePath[]): void {
  for (const a of paths) {
    const b = paths.find((o) => o.profile !== a.profile && inside(a.real, o.real));
    if (b !== undefined) {
      throw new Error(
        `The ${a.profile} and ${b.profile} profiles share a folder: ${a.setting} and ${b.setting} must not overlap.`,
      );
    }
  }
}
