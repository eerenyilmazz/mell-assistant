import { createHash, randomUUID } from 'node:crypto';
import { type FileHandle, lstat, open, readFile, rename, unlink } from 'node:fs/promises';
import { basename, dirname, join, relative, sep } from 'node:path';
import { mapFolderName, OutsideRootsError, resolveInside } from './fs-tools.js';

/** Both the new text and a file it replaces; larger files are not the work of a chat. */
export const MAX_WRITE_BYTES = 64 * 1024;
/** How much of the text a replacement removes is shown on the approval. */
const MAX_REMOVED_CHARS = 4_000;

/** Nothing was written; the message is first-party text and may reach the model. */
export class WriteRefused extends Error {}

/** The exact target the user approves (PLAN 9.4): any difference at execution stops the write. */
export interface WriteTarget {
  readonly path: string;
  readonly change: 'create' | 'replace';
  /** Size of the new text. */
  readonly bytes: number;
  /** The file as it is now; null when it does not exist. */
  readonly sha256: string | null;
  /** The lines a replacement takes away, cut to a bound; for the user to read, never the model. */
  readonly removed: string;
  readonly removedLines: number;
}

const lines = (text: string): string[] => (text === '' ? [] : text.split('\n'));

/** The old lines between the common start and the common end of both texts. */
function removedBlock(before: string, after: string): string[] {
  const [a, b] = [lines(before), lines(after)];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) {
    end += 1;
  }
  return a.slice(start, a.length - end);
}

const exists = async (path: string) => {
  try {
    return await lstat(path);
  } catch (e) {
    if ((e as { code?: string }).code === 'ENOENT') return undefined;
    throw e;
  }
};

const textOf = (file: Buffer): string => {
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(file);
    if (!text.includes('\0')) return text;
  } catch {
    /* not UTF-8 */
  }
  throw new WriteRefused('Only text files are replaced.');
};

/**
 * Where the text would go and what it would change; writes nothing. The folder must exist inside
 * the roots. Hidden files and folders are refused: they configure shells, editors and git hooks,
 * so text written there can run later as a program.
 */
export async function resolveWrite(
  roots: readonly string[],
  requested: string,
  content: string,
): Promise<WriteTarget> {
  const bytes = Buffer.byteLength(content);
  if (bytes > MAX_WRITE_BYTES) throw new WriteRefused('The text is larger than 64 KiB.');
  if (content.includes('\0')) throw new WriteRefused('Only text is written.');
  // Control and direction characters can make a path look like another one on the approval.
  if (/[\p{Cc}\p{Cf}]/u.test(requested)) {
    throw new WriteRefused('The path holds characters that do not show.');
  }
  const mapped = mapFolderName(roots, requested);
  const name = basename(mapped);
  if (name === '' || name === '.' || name === '..' || /[\\/]$/.test(requested)) {
    throw new WriteRefused('The path needs a file name.');
  }
  const folder = await resolveInside(roots, dirname(mapped));
  const path = join(folder, name);
  await refuseHidden(roots, path);

  const now = await exists(path);
  if (now === undefined) {
    return { path, change: 'create', bytes, sha256: null, removed: '', removedLines: 0 };
  }
  // A link would carry the write to another place than the one shown.
  if (!now.isFile()) throw new WriteRefused('The path is a folder or a link, not a file.');
  if (now.size > MAX_WRITE_BYTES) {
    throw new WriteRefused('The existing file is larger than 64 KiB.');
  }
  const file = await readFile(path);
  const block = removedBlock(textOf(file), content);
  const removed = block.join('\n');
  return {
    path,
    change: 'replace',
    bytes,
    sha256: createHash('sha256').update(file).digest('hex'),
    removed:
      removed.length > MAX_REMOVED_CHARS
        ? `${removed.slice(0, MAX_REMOVED_CHARS)}\n[cut here; there is more]`
        : removed,
    removedLines: block.length,
  };
}

/** Only the part below the root counts: the user chose the root itself. */
async function refuseHidden(roots: readonly string[], path: string): Promise<void> {
  for (const root of roots) {
    let real: string;
    try {
      real = await resolveInside([root], root);
    } catch {
      continue; // This root is missing; another one holds the path.
    }
    const below = relative(real, path).split(sep);
    if (below[0] === '..') continue;
    if (below.some((part) => part.startsWith('.'))) {
      throw new WriteRefused('Hidden files and folders are not written.');
    }
    return;
  }
  throw new OutsideRootsError();
}

const FIELDS = ['path', 'change', 'bytes', 'sha256'] as const;

/**
 * Writes the text if the target is still exactly the approved one. A new file is never created
 * over one that appeared meanwhile; a replacement goes through a temporary file, so the old text
 * stays whole if anything fails.
 */
export async function writeApproved(
  roots: readonly string[],
  requested: string,
  content: string,
  approved: Readonly<Record<string, unknown>>,
): Promise<WriteTarget> {
  const check = async (): Promise<WriteTarget> => {
    const now = await resolveWrite(roots, requested, content);
    if (FIELDS.some((f) => now[f] !== approved[f])) {
      throw new WriteRefused('The file changed since it was approved; nothing was written.');
    }
    return now;
  };
  const target = await check();
  if (target.change === 'create') {
    await fill(await open(target.path, 'wx'), target.path, content);
    return target;
  }
  const { mode } = await lstat(target.path);
  const temporary = join(dirname(target.path), `.mell-${randomUUID()}.tmp`);
  await fill(await open(temporary, 'wx', 0o600), temporary, content, mode & 0o777);
  try {
    await check();
    await rename(temporary, target.path);
  } catch (e) {
    await unlink(temporary).catch(() => undefined);
    throw e;
  }
  return target;
}

/** Writes and syncs a file just created by us; on failure it is removed again. */
async function fill(
  handle: FileHandle,
  path: string,
  content: string,
  mode?: number,
): Promise<void> {
  try {
    await handle.writeFile(content, 'utf8');
    if (mode !== undefined) await handle.chmod(mode);
    await handle.sync();
  } catch (e) {
    await unlink(path).catch(() => undefined);
    throw e;
  } finally {
    await handle.close();
  }
}
