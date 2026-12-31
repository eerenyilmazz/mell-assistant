import { cpus, freemem, loadavg, totalmem } from 'node:os';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { LIMITS, OutsideRootsError, listDir, readFileCapped } from './fs-tools.js';

const json = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
  structuredContent: value as Record<string, unknown>,
});

const failure = (e: unknown) => {
  // Never echo paths or OS error text from outside the roots back to the model.
  const message =
    e instanceof OutsideRootsError
      ? e.message
      : (e as { code?: string }).code === 'ENOENT'
        ? 'Not found.'
        : 'Could not read the path.';
  return { content: [{ type: 'text' as const, text: message }], isError: true };
};

/** The device MCP server (PLAN 9.7). Reads only inside `roots`; no network, no port. */
export function buildServer(roots: readonly string[]): McpServer {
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

  return server;
}
