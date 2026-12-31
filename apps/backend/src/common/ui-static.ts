import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Serves the built UI (ADR 0030) from `dir`, so the desktop window and the API share one origin
 * and the SameSite=Strict session cookie and CSRF rules apply unchanged. Only files under the
 * real path of `dir` are served; unknown paths fall back to index.html (single-page app), and
 * /api paths are never answered here. The Host header is checked like on the API.
 */
export async function serveUi(
  fastify: FastifyInstance,
  dir: string,
  hosts: ReadonlySet<string>,
): Promise<void> {
  const root = await realpath(resolve(dir));
  const index = join(root, 'index.html');
  await stat(index); // fails closed at startup when the UI is not built

  const file = async (urlPath: string): Promise<string> => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(urlPath);
    } catch {
      return index;
    }
    if (decoded.includes('\0')) return index;
    try {
      const real = await realpath(join(root, decoded));
      if (!real.startsWith(root + sep)) return index;
      return (await stat(real)).isFile() ? real : index;
    } catch {
      return index;
    }
  };

  fastify.get('/*', async (req, reply) => {
    const path = req.url.split('?')[0] ?? '/';
    if (path === '/api' || path.startsWith('/api/')) {
      return reply
        .code(404)
        .type('application/problem+json')
        .send({ type: 'about:blank', title: 'Not Found', status: 404, code: 'NOT_FOUND' });
    }
    if (!hosts.has(req.headers.host ?? '')) return reply.code(421).send('Misdirected request');
    const target = await file(path);
    const type = TYPES[extname(target)] ?? 'application/octet-stream';
    void reply
      .header('x-content-type-options', 'nosniff')
      .header('referrer-policy', 'no-referrer')
      .header('content-security-policy', "frame-ancestors 'none'")
      // Hashed build assets never change; the page itself is always fetched fresh.
      .header(
        'cache-control',
        target.includes(`${sep}_app${sep}immutable${sep}`)
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      )
      .type(type);
    return reply.send(await readFile(target));
  });
}
