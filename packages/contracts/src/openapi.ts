import { z } from 'zod';
import { ProblemDetails } from './errors.js';
import { HealthResponse, ReadyResponse } from './health.js';

const schemas = { HealthResponse, ReadyResponse, ProblemDetails };

function jsonContent(name: keyof typeof schemas) {
  return { 'application/json': { schema: { $ref: `#/components/schemas/${name}` } } };
}

/** OpenAPI 3.1 document generated from the Zod schemas. Output is deterministic. */
export function buildOpenApi(version = '0.1.0'): Record<string, unknown> {
  const components = Object.fromEntries(
    Object.entries(schemas).map(([name, schema]) => {
      const json: Record<string, unknown> = {
        ...z.toJSONSchema(schema, { target: 'draft-2020-12' }),
      };
      delete json['$schema'];
      return [name, json];
    }),
  );
  return {
    openapi: '3.1.0',
    info: { title: 'Mell API', version },
    paths: {
      '/api/health': {
        get: {
          operationId: 'getHealth',
          summary: 'Liveness; unauthenticated, no data',
          responses: {
            '200': { description: 'Process is up', content: jsonContent('HealthResponse') },
          },
        },
      },
      '/api/ready': {
        get: {
          operationId: 'getReady',
          summary: 'Readiness of required dependencies',
          responses: {
            '200': { description: 'Ready', content: jsonContent('ReadyResponse') },
            '503': { description: 'NOT_READY', content: jsonContent('ProblemDetails') },
          },
        },
      },
    },
    components: { schemas: components },
  };
}
