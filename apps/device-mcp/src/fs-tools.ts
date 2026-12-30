import { open, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

/** Per-call limits (PLAN 9.7, SEC-07): a big file or folder cannot flood the context. */
export const LIMITS = { maxReadBytes: 64 * 1024, maxEntries: 200, maxDepth: 3 } as const;

export class OutsideRootsError extends Error {
  constructor() {
    super('Path is outside the configured directories.');
  }
}

const inside = (root: string, target: string): boolean =>
  target === root || target.startsWith(root.endsWith(sep) ? root : root + sep);

/**
 * Resolves `path` (absolute, or relative to the first root) and follows symlinks; the real path
 * must lie inside one of the real roots. Missing paths and escapes both fail.
 */
export async function resolveInside(roots: readonly string[], path: string): Promise<string> {
  const first = roots[0];
  if (first === undefined) throw new OutsideRootsError();
  const candidate = isAbsolute(path) ? resolve(path) : resolve(first, path);
  const real = await realpath(candidate);
  for (const root of roots) {
    if (inside(await realpath(root), real)) return real;
  }
  throw new OutsideRootsError();
}

export interface ListEntry {
  readonly path: string;
  readonly type: 'file' | 'directory' | 'symlink' | 'other';
}

export interface ListResult {
  readonly root: string;
  readonly entries: ListEntry[];
  readonly truncated: boolean;
}

/** Breadth-first listing; symlinks are reported, never followed. */
export async function listDir(
  roots: readonly string[],
  path: string,
  depth: number,
  pattern?: string,
): Promise<ListResult> {
  const root = await resolveInside(roots, path);
  const maxDepth = Math.min(Math.max(depth, 1), LIMITS.maxDepth);
  const match = pattern === undefined ? undefined : globToRegExp(pattern);
  const entries: ListEntry[] = [];
  let truncated = false;
  let level: string[] = [root];
  for (let d = 1; d <= maxDepth && level.length > 0 && !truncated; d += 1) {
    const next: string[] = [];
    for (const dir of level) {
      for (const e of await readdir(dir, { withFileTypes: true })) {
        const full = join(dir, e.name);
        const type = e.isSymbolicLink()
          ? 'symlink'
          : e.isDirectory()
            ? 'directory'
            : e.isFile()
              ? 'file'
              : 'other';
        if (type === 'directory') next.push(full);
        if (match !== undefined && !match.test(e.name)) continue;
        if (entries.length === LIMITS.maxEntries) {
          truncated = true;
          break;
        }
        entries.push({ path: relative(root, full).split(sep).join('/'), type });
      }
      if (truncated) break;
    }
    level = next;
  }
  return { root, entries, truncated };
}

export interface ReadResult {
  readonly path: string;
  readonly content: string;
  readonly bytesRead: number;
  readonly truncated: boolean;
}

/** Reads at most `maxReadBytes`; a longer file is cut and marked truncated. */
export async function readFileCapped(roots: readonly string[], path: string): Promise<ReadResult> {
  const real = await resolveInside(roots, path);
  const handle = await open(real, 'r');
  try {
    const buf = Buffer.alloc(LIMITS.maxReadBytes + 1);
    const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
    const truncated = bytesRead > LIMITS.maxReadBytes;
    const used = Math.min(bytesRead, LIMITS.maxReadBytes);
    return {
      path: real,
      content: buf.subarray(0, used).toString('utf8'),
      bytesRead: used,
      truncated,
    };
  } finally {
    await handle.close();
  }
}

/** `*` and `?` only; everything else is literal. */
function globToRegExp(glob: string): RegExp {
  const body = glob
    .split('')
    .map((c) => (c === '*' ? '.*' : c === '?' ? '.' : c.replace(/[\\^$.|+()[\]{}]/g, '\\$&')))
    .join('');
  return new RegExp(`^${body}$`, 'i');
}
