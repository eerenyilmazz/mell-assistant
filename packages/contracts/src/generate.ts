import { mkdirSync, writeFileSync } from 'node:fs';
import { buildOpenApi } from './openapi.js';

mkdirSync('openapi', { recursive: true });
writeFileSync('openapi/openapi.json', `${JSON.stringify(buildOpenApi(), null, 2)}\n`);
