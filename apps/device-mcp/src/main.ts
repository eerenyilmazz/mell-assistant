#!/usr/bin/env node
import { delimiter } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { buildServer } from './server.js';

// Spawned by the backend over stdio (ADR 0009): it opens no port. stdout is the protocol,
// so diagnostics go to stderr only.
const roots = (process.env['MELL_FS_ROOTS'] ?? '').split(delimiter).filter((r) => r !== '');
if (roots.length === 0) {
  process.stderr.write('MELL_FS_ROOTS is empty: no directory is readable.\n');
}
await buildServer(roots).connect(new StdioServerTransport());
