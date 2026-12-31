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

/** Lower case without diacritics, so "İndirilenler", "Indirilenler" and "indirilenler" match. */
const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ı/g, 'i');

/** Usual Turkish (and English) names of the standard folders, by the folder's own name. */
const FOLDER_NAMES: Readonly<Record<string, readonly string[]>> = {
  downloads: ['downloads', 'indirilenler', 'indirilenlerim', 'indirmeler', 'indirmelerim'],
  documents: ['documents', 'belgeler', 'belgelerim', 'dokumanlar', 'dokumanlarim'],
  desktop: ['desktop', 'masaustu', 'masaustum'],
  pictures: ['pictures', 'resimler', 'resimlerim', 'fotograflar', 'fotograflarim'],
  music: ['music', 'muzik', 'muziklerim'],
  videos: ['videos', 'videolar', 'videolarim'],
};

/**
 * Found in spike S1: models pass the folder the user named ("/Indirilenler", "belgelerim",
 * "~/Downloads") rather than its real path. When the first segment names a configured root by its
 * own name or a usual Turkish name, it is mapped to that root. Anything else is left unchanged,
 * so the scope check below still decides.
 */
export function mapFolderName(roots: readonly string[], path: string): string {
  const parts = path
    .replace(/^~(?=\/|\\|$)/, '')
    .split(/[\\/]+/)
    .filter((p) => p !== '');
  const head = parts[0];
  if (head === undefined) return path;
  const wanted = fold(head);
  for (const root of roots) {
    const name = fold(
      root
        .split(/[\\/]+/)
        .filter((p) => p !== '')
        .at(-1) ?? '',
    );
    const names = FOLDER_NAMES[name] ?? [name];
    if (name === wanted || names.includes(wanted)) return join(root, ...parts.slice(1));
  }
  return path;
}

/**
 * Resolves `path` (absolute, or relative to the first root) and follows symlinks; the real path
 * must lie inside one of the real roots. Missing paths and escapes both fail.
 */
export async function resolveInside(roots: readonly string[], requested: string): Promise<string> {
  const first = roots[0];
  if (first === undefined) throw new OutsideRootsError();
  const path = mapFolderName(roots, requested);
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
  const match = pattern === undefined ? undefined : globToRegExp(normalizePattern(pattern));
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

/**
 * Found in spike S1: models write ".pdf", "pdf" or "\.txt$" for "*.pdf" and "*.txt". These forms
 * become the glob that was meant; anything else is used as given.
 */
export function normalizePattern(pattern: string): string {
  const p = pattern.trim();
  const regexExt = /^\^?\\?\.([\w-]{1,10})\$?$/.exec(p);
  if (regexExt !== null) return `*.${regexExt[1] ?? ''}`;
  if (/^[a-z0-9]{1,5}$/i.test(p)) return `*.${p}`;
  return p;
}

/** `*` and `?` only; everything else is literal. */
function globToRegExp(glob: string): RegExp {
  const body = glob
    .split('')
    .map((c) => (c === '*' ? '.*' : c === '?' ? '.' : c.replace(/[\\^$.|+()[\]{}]/g, '\\$&')))
    .join('');
  return new RegExp(`^${body}$`, 'i');
}
