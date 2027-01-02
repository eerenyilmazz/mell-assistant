import { cpus, freemem, loadavg, totalmem } from 'node:os';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  type App,
  type Launcher,
  applicationDirs,
  checkUrl,
  linuxLauncher,
  listApps,
  resolveApp,
} from './apps.js';
import { LIMITS, OutsideRootsError, listDir, readFileCapped, resolveInside } from './fs-tools.js';
import { MAX_WRITE_BYTES, WriteRefused, resolveWrite, writeApproved } from './fs-write.js';
import { MEDIA_ACTIONS, type MediaControl, playerctl, spotifyLink, youtubeLink } from './media.js';

const json = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
  structuredContent: value as Record<string, unknown>,
});

const failure = (e: unknown, otherwise = 'Could not read the path.') => {
  // Never echo paths or OS error text from outside the roots back to the model.
  const message =
    e instanceof OutsideRootsError || e instanceof WriteRefused
      ? e.message
      : (e as { code?: string }).code === 'ENOENT'
        ? 'Not found.'
        : otherwise;
  return { content: [{ type: 'text' as const, text: message }], isError: true };
};

/**
 * Request metadata set by the backend, never by the model: `target` asks for the exact target and
 * writes nothing; `approved` carries the target the call is bound to (PLAN 9.4).
 */
const TARGET_META = 'mell/target';
const APPROVED_META = 'mell/approved';

/** The device MCP server (PLAN 9.7). Works only inside `roots`; no network, no port. */
export interface ServerOptions {
  readonly launcher?: Launcher;
  readonly appDirs?: readonly string[];
  readonly media?: MediaControl;
}

export function buildServer(roots: readonly string[], opts: ServerOptions = {}): McpServer {
  const server = new McpServer({ name: 'mell-device', version: '0.1.0' });

  server.registerTool(
    'filesystem.list',
    {
      description: `List entries under a configured directory, for example to find pictures, PDFs or the newest file. At most ${String(LIMITS.maxEntries)} entries and depth ${String(LIMITS.maxDepth)}; symlinks are not followed.`,
      inputSchema: {
        path: z.string().min(1).max(1024),
        depth: z.number().int().min(1).max(LIMITS.maxDepth).default(1),
        pattern: z.string().max(100).describe('File name glob, for example *.pdf').optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ path, depth, pattern }) => {
      try {
        return json(await listDir(roots, path, depth, pattern));
      } catch (e) {
        return failure(e);
      }
    },
  );

  server.registerTool(
    'filesystem.read',
    {
      description: `Read a text file inside a configured directory. At most ${String(LIMITS.maxReadBytes)} bytes; longer files are marked truncated.`,
      inputSchema: { path: z.string().min(1).max(1024) },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ path }) => {
      try {
        return json(await readFileCapped(roots, path));
      } catch (e) {
        return failure(e);
      }
    },
  );

  // Files pack (P4-08). Without the approved target in the request nothing is written, so a caller
  // that skips the gate gets a refusal.
  server.registerTool(
    'filesystem.write',
    {
      description: `Create a text file, or replace the whole text of one, inside a configured directory. The folder must exist. At most ${String(MAX_WRITE_BYTES)} bytes. The user sees the path and the text and approves each write.`,
      inputSchema: {
        path: z.string().min(1).max(1024).describe('File path with its name, e.g. notes/todo.md'),
        content: z.string().max(MAX_WRITE_BYTES).describe('The complete new text of the file'),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async ({ path, content }, { _meta: meta }) => {
      try {
        if (meta?.[TARGET_META] === true) {
          return json(await resolveWrite(roots, path, content));
        }
        const approved = meta?.[APPROVED_META];
        if (typeof approved !== 'object' || approved === null) {
          throw new WriteRefused('The write was not approved.');
        }
        const done = await writeApproved(roots, path, content, approved as Record<string, unknown>);
        // No path or old text: the result is first-party fields only and does not taint (9.3).
        return json({ written: done.change, bytes: done.bytes });
      } catch (e) {
        return failure(e, 'The file was not written.');
      }
    },
  );

  server.registerTool(
    'system.status',
    {
      description: 'CPU load, core count and memory use of this computer.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () =>
      json({
        cores: cpus().length,
        load1: loadavg()[0] ?? 0,
        memoryTotalBytes: totalmem(),
        memoryFreeBytes: freemem(),
        gpu: null,
      }),
  );

  // Apps and URLs pack (PLAN 6.3, P3-04). The backend offers these only while the user has the
  // pack turned on; its policy (Launch class, URL as free text) decides each call.
  const launcher = opts.launcher ?? linuxLauncher;
  const dirs = opts.appDirs ?? applicationDirs();
  const refused = (text: string) => ({ content: [{ type: 'text' as const, text }], isError: true });
  const brief = (a: App) => ({ id: a.id, name: a.name });

  server.registerTool(
    'apps.list',
    {
      description: 'List installed applications, optionally filtered by a name.',
      inputSchema: { query: z.string().max(100).optional() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query }) => {
      const apps = await listApps(dirs);
      const hits =
        query === undefined ? apps : apps.filter((a) => resolveApp([a], query).kind === 'found');
      return json({ apps: hits.slice(0, 100).map(brief) });
    },
  );

  server.registerTool(
    'apps.launch',
    {
      description:
        'Open an installed application by name, for example IntelliJ or Firefox, optionally with a file or project folder inside the allowed folders.',
      inputSchema: {
        app: z.string().min(1).max(100).describe('Application name, for example IntelliJ'),
        path: z.string().max(1024).optional().describe('File or folder to open with it'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ app, path }) => {
      const found = resolveApp(await listApps(dirs), app);
      if (found.kind === 'none') return refused('No installed application matches that name.');
      if (found.kind === 'ambiguous') return json({ ambiguous: found.names });
      let files: string[] = [];
      if (path !== undefined) {
        try {
          files = [await resolveInside(roots, path)];
        } catch (e) {
          return failure(e);
        }
      }
      try {
        await launcher.launch(found.app, files);
      } catch {
        return refused('The application did not start.');
      }
      return json({ launched: found.app.id, name: found.app.name });
    },
  );

  server.registerTool(
    'urls.open',
    {
      description: 'Open an http or https link in the default browser.',
      inputSchema: { url: z.string().min(1).max(2000) },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ url }) => {
      let checked: URL;
      try {
        checked = checkUrl(url);
      } catch (e) {
        return refused(e instanceof Error ? e.message : 'Not a link.');
      }
      try {
        await launcher.openUrl(checked.href);
      } catch {
        return refused('The link did not open.');
      }
      return json({ opened: checked.host });
    },
  );

  // Media pack (P4-02). Links are built here from the query; the model never picks the address.
  server.registerTool(
    'media.youtube',
    {
      description:
        'Open a YouTube video by its link, or search YouTube for a song, video or channel.',
      inputSchema: {
        query: z.string().min(1).max(300).describe('A YouTube link or what to search for'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ query }) => {
      const link = youtubeLink(query);
      try {
        await launcher.openUrl(link);
      } catch {
        return refused('YouTube did not open.');
      }
      return json({ opened: new URL(link).host, search: link.includes('/results?') });
    },
  );

  server.registerTool(
    'media.spotify',
    {
      description:
        'Play music on Spotify: opens Spotify and searches for the song, artist, album or playlist.',
      inputSchema: {
        query: z.string().min(1).max(300).describe('Song, artist, album or playlist'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ query }) => {
      const installed = resolveApp(await listApps(dirs), 'spotify').kind === 'found';
      try {
        await launcher.openUrl(spotifyLink(query, installed));
      } catch {
        return refused('Spotify did not open.');
      }
      return json({ opened: installed ? 'spotify app' : 'open.spotify.com' });
    },
  );

  const media = opts.media ?? playerctl;
  server.registerTool(
    'media.control',
    {
      description:
        'Play, pause, toggle, or skip to the next or previous track in the active player.',
      inputSchema: { action: z.enum(MEDIA_ACTIONS) },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ action }) => {
      try {
        await media.control(action);
      } catch {
        return refused('No media player answered.');
      }
      return json({ action });
    },
  );

  return server;
}
