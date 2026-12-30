import { z } from 'zod';
import { ProblemDetails } from './errors.js';
import { HealthResponse, ReadyResponse } from './health.js';
import { SessionCreateRequest, SessionCreateResponse } from './session.js';

const schemas = {
  HealthResponse,
  ReadyResponse,
  ProblemDetails,
  SessionCreateRequest,
  SessionCreateResponse,
};

function jsonContent(name: keyof typeof schemas) {
  return { 'application/json': { schema: { $ref: `#/components/schemas/${name}` } } };
}

function problem(description: string) {
  return { description, content: jsonContent('ProblemDetails') };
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
            '403': problem('ORIGIN_REJECTED'),
          },
        },
      },
      '/api/ready': {
        get: {
          operationId: 'getReady',
          summary: 'Readiness of required dependencies',
          responses: {
            '200': { description: 'Ready', content: jsonContent('ReadyResponse') },
            '401': problem('UNAUTHENTICATED'),
            '403': problem('ORIGIN_REJECTED'),
            '503': problem('NOT_READY; detail names the failing checks'),
          },
        },
      },
      '/api/session': {
        post: {
          operationId: 'createSession',
          summary: 'Exchange the one-time launch token for a session cookie',
          requestBody: { required: true, content: jsonContent('SessionCreateRequest') },
          responses: {
            '201': {
              description: 'Session created; sets the HttpOnly session cookie',
              content: jsonContent('SessionCreateResponse'),
            },
            '400': problem('VALIDATION_FAILED'),
            '401': problem('UNAUTHENTICATED: token invalid, expired or already used'),
            '403': problem('ORIGIN_REJECTED'),
          },
        },
        delete: {
          operationId: 'deleteSession',
          summary: 'End the session',
          parameters: [
            { name: 'X-CSRF-Token', in: 'header', required: true, schema: { type: 'string' } },
          ],
          responses: {
            '204': { description: 'Session ended; cookie cleared' },
            '401': problem('UNAUTHENTICATED'),
            '403': problem('ORIGIN_REJECTED or CSRF_INVALID'),
          },
        },
      },
    },
    components: { schemas: components },
  };
}
