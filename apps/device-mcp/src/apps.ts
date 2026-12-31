import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** One installed application, from its `.desktop` entry (freedesktop Desktop Entry spec). */
export interface App {
  /** File name, e.g. `jetbrains-idea.desktop`. */
  readonly id: string;
  readonly name: string;
  readonly genericName?: string;
  readonly keywords: readonly string[];
  readonly path: string;
}

/** Parses the `[Desktop Entry]` group; hidden, NoDisplay and non-Application entries are skipped. */
export function parseDesktopEntry(id: string, path: string, text: string): App | undefined {
  const fields = new Map<string, string>();
  let inEntry = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      inEntry = line === '[Desktop Entry]';
      continue;
    }
    if (!inEntry || line === '' || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    // Localised names (Name[tr]) are kept next to the plain ones.
    if (!fields.has(key)) fields.set(key, line.slice(eq + 1).trim());
  }
  if (fields.get('Type') !== 'Application') return undefined;
  if (fields.get('NoDisplay') === 'true' || fields.get('Hidden') === 'true') return undefined;
  const name = fields.get('Name[tr]') ?? fields.get('Name');
  if (name === undefined || name === '') return undefined;
  const generic = fields.get('GenericName[tr]') ?? fields.get('GenericName');
  const keywords = [fields.get('Keywords[tr]'), fields.get('Keywords'), fields.get('Name')]
    .filter((k): k is string => k !== undefined)
    .flatMap((k) => k.split(';'))
    .map((k) => k.trim())
    .filter((k) => k !== '');
  return { id, name, ...(generic === undefined ? {} : { genericName: generic }), keywords, path };
}

/** XDG application folders, user first so a user entry overrides a system one. */
export function applicationDirs(env: NodeJS.ProcessEnv = process.env): string[] {
  const dataHome = env['XDG_DATA_HOME'] ?? join(homedir(), '.local/share');
  const dataDirs = (env['XDG_DATA_DIRS'] ?? '/usr/local/share:/usr/share').split(':');
  return [
    join(dataHome, 'applications'),
    join(homedir(), '.local/share/flatpak/exports/share/applications'),
    '/var/lib/flatpak/exports/share/applications',
    ...dataDirs.map((d) => join(d, 'applications')),
  ];
}

export async function listApps(dirs: readonly string[]): Promise<App[]> {
  const seen = new Map<string, App>();
  for (const dir of dirs) {
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const n of names.filter((x) => x.endsWith('.desktop')).sort()) {
      if (seen.has(n)) continue;
      try {
        const app = parseDesktopEntry(n, join(dir, n), await readFile(join(dir, n), 'utf8'));
        if (app !== undefined) seen.set(n, app);
      } catch {
        /* unreadable entry: skipped */
      }
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

const fold = (s: string): string =>
  s
    .replace(/I/g, 'ı')
    .replace(/İ/g, 'i')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/[^\p{L}\p{N}]+/gu, '');

export type Resolution =
  | { readonly kind: 'found'; readonly app: App }
  | { readonly kind: 'ambiguous'; readonly names: readonly string[] }
  | { readonly kind: 'none' };

/**
 * Finds the app the user named ("IntelliJ", "vs code", "firefox"). Spike S1 and S10: models and
 * speech recognition spell names loosely, so matching folds case and diacritics and accepts the
 * name, a keyword or the file id. Several equally good matches are returned, never guessed.
 */
export function resolveApp(apps: readonly App[], query: string): Resolution {
  const q = fold(query.replace(/\.desktop$/, ''));
  if (q.length < 2) return { kind: 'none' };
  const score = (a: App): number => {
    const id = fold(a.id.replace(/\.desktop$/, ''));
    const name = fold(a.name);
    if (id === q || name === q) return 4;
    if (name.startsWith(q) || id.includes(q)) return 3;
    if (name.includes(q) || a.keywords.some((k) => fold(k) === q)) return 2;
    if (
      a.keywords.some((k) => fold(k).includes(q)) ||
      (a.genericName !== undefined && fold(a.genericName).includes(q))
    ) {
      return 1;
    }
    return 0;
  };
  const ranked = apps.map((a) => ({ a, s: score(a) })).filter((x) => x.s > 0);
  if (ranked.length === 0) return { kind: 'none' };
  const best = Math.max(...ranked.map((x) => x.s));
  const top = ranked.filter((x) => x.s === best);
  if (top.length === 1 && top[0] !== undefined) return { kind: 'found', app: top[0].a };
  return { kind: 'ambiguous', names: top.map((x) => x.a.name).slice(0, 10) };
}

/** Starts programs; the Linux adapter is the real one, tests use a fake (ADR 0029: host-tagged). */
export interface Launcher {
  launch(app: App, files: readonly string[]): Promise<void>;
  openUrl(url: string): Promise<void>;
}

/**
 * Linux adapter (PLAN 6.3): `.desktop` entries through `gio launch`, URLs through `xdg-open`.
 * Arguments go to execFile, never through a shell.
 */
export const linuxLauncher: Launcher = {
  async launch(app, files) {
    await run('gio', ['launch', app.path, ...files], { timeout: 10_000 });
  },
  async openUrl(url) {
    await run('xdg-open', [url], { timeout: 10_000 });
  },
};

/** http and https only, no credentials in the URL, at most 2000 characters. */
export function checkUrl(raw: string): URL {
  if (raw.length > 2000) throw new Error('URL too long.');
  const url = new URL(raw);
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw new Error('Only http and https links open.');
  if (url.username !== '' || url.password !== '')
    throw new Error('Links with credentials are not opened.');
  return url;
}
