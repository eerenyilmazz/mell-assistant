import { z } from 'zod';
import { ProblemDetails } from './errors.js';
import { HealthResponse, ReadyResponse } from './health.js';
import { SessionCreateRequest, SessionCreateResponse } from './session.js';
import { SendMessageRequest, StreamEvent } from './sse.js';
import {
  ConversationResponse,
  CreateConversationRequest,
  CreateModelRequest,
  MessageResponse,
  CreateProviderRequest,
  ModelResponse,
  Profile,
  ProviderResponse,
  UsageSummary,
} from './catalog.js';
import {
  CreateMemoryEntryRequest,
  CreateMemoryScopeRequest,
  MemoryEntryResponse,
  MemoryExportResponse,
  MemoryScopeResponse,
  SupersedeMemoryEntryRequest,
} from './memory.js';
import { DefinitionApprovalRequest, ToolResponse } from './tools.js';
import { ApprovalDecisionRequest, ApprovalResponse } from './approvals.js';
import { ActivityResponse } from './activity.js';

const schemas = {
  HealthResponse,
  ReadyResponse,
  ProblemDetails,
  SessionCreateRequest,
  SessionCreateResponse,
  SendMessageRequest,
  StreamEvent,
  Profile,
  ProviderResponse,
  CreateProviderRequest,
  ModelResponse,
  CreateModelRequest,
  UsageSummary,
  ConversationResponse,
  CreateConversationRequest,
  MessageResponse,
  MemoryScopeResponse,
  CreateMemoryScopeRequest,
  MemoryEntryResponse,
  CreateMemoryEntryRequest,
  SupersedeMemoryEntryRequest,
  MemoryExportResponse,
  ToolResponse,
  DefinitionApprovalRequest,
  ApprovalResponse,
  ApprovalDecisionRequest,
  ActivityResponse,
};

const KEY_HEADERS = [
  {
    name: 'Idempotency-Key',
    in: 'header',
    required: true,
    schema: { type: 'string', format: 'uuid' },
  },
  { name: 'X-CSRF-Token', in: 'header', required: true, schema: { type: 'string' } },
];

function listOf(name: keyof typeof schemas): object {
  return {
    type: 'object',
    required: ['items'],
    properties: { items: { type: 'array', items: { $ref: `#/components/schemas/${name}` } } },
  };
}

function collection(
  operation: string,
  item: keyof typeof schemas,
  create?: keyof typeof schemas,
  request?: keyof typeof schemas,
) {
  return {
    get: {
      operationId: `list${operation}`,
      responses: {
        '200': { description: 'OK', content: { 'application/json': { schema: listOf(item) } } },
        '401': problem('UNAUTHENTICATED'),
      },
    },
    ...(create === undefined || request === undefined
      ? {}
      : {
          post: {
            operationId: `create${operation}`,
            parameters: KEY_HEADERS,
            requestBody: { required: true, content: jsonContent(request) },
            responses: {
              '201': { description: 'Created', content: jsonContent(create) },
              '400': problem('VALIDATION_FAILED'),
              '401': problem('UNAUTHENTICATED'),
              '403': problem('ORIGIN_REJECTED or CSRF_INVALID'),
            },
          },
        }),
  };
}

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
      '/api/profiles': collection('Profiles', 'Profile'),
      '/api/tools': collection('Tools', 'ToolResponse'),
      '/api/approvals/pending': collection('PendingApprovals', 'ApprovalResponse'),
      '/api/activity': collection('Activity', 'ActivityResponse'),
      '/api/memory/scopes': collection(
        'MemoryScopes',
        'MemoryScopeResponse',
        'MemoryScopeResponse',
        'CreateMemoryScopeRequest',
      ),
      '/api/memory/entries': collection(
        'MemoryEntries',
        'MemoryEntryResponse',
        'MemoryEntryResponse',
        'CreateMemoryEntryRequest',
      ),
      '/api/ai/providers': collection(
        'Providers',
        'ProviderResponse',
        'ProviderResponse',
        'CreateProviderRequest',
      ),
      '/api/ai/models': collection(
        'Models',
        'ModelResponse',
        'ModelResponse',
        'CreateModelRequest',
      ),
      '/api/ai/usage': collection('Usage', 'UsageSummary'),
      '/api/conversations': collection(
        'Conversations',
        'ConversationResponse',
        'ConversationResponse',
        'CreateConversationRequest',
      ),
      '/api/conversations/{id}/messages': {
        get: {
          operationId: 'listMessages',
          summary: 'Messages of a conversation, oldest first (last 200)',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            '200': {
              description: 'OK',
              content: { 'application/json': { schema: listOf('MessageResponse') } },
            },
            '401': problem('UNAUTHENTICATED'),
            '404': problem('NOT_FOUND'),
          },
        },
        post: {
          operationId: 'sendMessage',
          summary: 'Send a message; the answer streams as server-sent events (StreamEvent)',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
            {
              name: 'Idempotency-Key',
              in: 'header',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
            { name: 'X-CSRF-Token', in: 'header', required: true, schema: { type: 'string' } },
          ],
          requestBody: { required: true, content: jsonContent('SendMessageRequest') },
          responses: {
            '200': {
              description: 'text/event-stream; each frame carries one StreamEvent',
              content: {
                'text/event-stream': { schema: { $ref: '#/components/schemas/StreamEvent' } },
              },
            },
            '400': problem('VALIDATION_FAILED'),
            '401': problem('UNAUTHENTICATED'),
            '403': problem('ORIGIN_REJECTED or CSRF_INVALID'),
            '404': problem('NOT_FOUND'),
            '409': problem('IDEMPOTENCY_KEY_REUSED or TURN_IN_PROGRESS'),
            '422': problem('DATA_TIER_INSUFFICIENT'),
          },
        },
      },
      '/api/turns/{id}/cancellation': {
        post: {
          operationId: 'cancelTurn',
          summary: 'Ask a running turn to stop',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            {
              name: 'Idempotency-Key',
              in: 'header',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
            { name: 'X-CSRF-Token', in: 'header', required: true, schema: { type: 'string' } },
          ],
          responses: {
            '202': { description: 'The turn is stopping' },
            '401': problem('UNAUTHENTICATED'),
            '403': problem('ORIGIN_REJECTED or CSRF_INVALID'),
            '409': problem('TURN_NOT_CANCELLABLE'),
          },
        },
      },
      '/api/session': {
        get: {
          operationId: 'getSession',
          summary: 'The current session (a reloaded page gets its CSRF token back)',
          responses: {
            '200': { description: 'OK', content: jsonContent('SessionCreateResponse') },
            '401': problem('UNAUTHENTICATED'),
            '403': problem('ORIGIN_REJECTED'),
          },
        },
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
