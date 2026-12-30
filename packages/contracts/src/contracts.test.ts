import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ERROR_CODES, PageQuery, ProblemDetails, buildOpenApi, problemType } from './index.js';

test('every error code has a stable problem type', () => {
  assert.equal(problemType('NOT_READY'), 'https://mell.local/errors/not-ready');
  assert.equal(new Set(ERROR_CODES).size, ERROR_CODES.length);
});

test('ProblemDetails accepts a documented body and rejects an unknown shape', () => {
  const body = {
    type: problemType('NOT_READY'),
    title: 'Not ready',
    status: 503,
    code: 'NOT_READY',
    traceId: 'abc',
    errors: [],
  };
  assert.ok(ProblemDetails.safeParse(body).success);
  assert.ok(!ProblemDetails.safeParse({ ...body, status: 200 }).success);
});

test('page query defaults to 50 and caps at 200', () => {
  assert.equal(PageQuery.parse({}).limit, 50);
  assert.ok(!PageQuery.safeParse({ limit: 201 }).success);
});

test('every $ref in the OpenAPI document resolves', () => {
  const doc = buildOpenApi();
  const text = JSON.stringify(doc);
  const refs = [...text.matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)].map((m) => m[1]);
  const schemas = (doc.components as { schemas: Record<string, unknown> }).schemas;
  assert.ok(refs.length > 0);
  for (const ref of refs) assert.ok(ref && ref in schemas, `unresolved ref ${String(ref)}`);
  assert.equal(doc.openapi, '3.1.0');
});

test('committed openapi.json is up to date (run `pnpm -F @mell/contracts generate`)', () => {
  // Checkouts with core.autocrlf=true turn LF into CRLF; compare content, not line endings.
  const committed = readFileSync('openapi/openapi.json', 'utf8').replaceAll('\r\n', '\n');
  assert.equal(committed, `${JSON.stringify(buildOpenApi(), null, 2)}\n`);
});
