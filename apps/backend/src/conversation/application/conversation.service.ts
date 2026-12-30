import type {
  ConversationResponse,
  CreateConversationRequest,
  MessageResponse,
  PageQuery,
} from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import type { ConversationPage, ConversationRepository } from '../domain/conversations.js';

/** What the HTTP layer needs from conversation management. */
export interface ConversationApi {
  list(query: PageQuery): Promise<ConversationPage>;
  create(input: CreateConversationRequest): Promise<ConversationResponse>;
  messages(conversationId: string): Promise<MessageResponse[]>;
}

const encode = (c: { updatedAt: string; id: string }): string =>
  Buffer.from(`${c.updatedAt}|${c.id}`).toString('base64url');

function decode(cursor: string): { updatedAt: string; id: string } {
  const [updatedAt, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  if (updatedAt === undefined || id === undefined || Number.isNaN(Date.parse(updatedAt))) {
    throw new ApiError(400, 'VALIDATION_FAILED', 'Cursor is invalid.', [
      { field: 'cursor', message: 'invalid' },
    ]);
  }
  return { updatedAt, id };
}

export class ConversationService implements ConversationApi {
  constructor(private readonly repo: ConversationRepository) {}

  async list(query: PageQuery): Promise<ConversationPage> {
    const rows = await this.repo.list(
      query.limit + 1,
      query.cursor === undefined ? undefined : decode(query.cursor),
    );
    const items = rows.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > query.limit && last !== undefined ? encode(last) : null,
    };
  }

  async messages(conversationId: string): Promise<MessageResponse[]> {
    const messages = await this.repo.messages(conversationId);
    if (messages === undefined) throw new ApiError(404, 'NOT_FOUND');
    return messages;
  }

  async create(input: CreateConversationRequest): Promise<ConversationResponse> {
    const created = await this.repo.create(input);
    if (created === undefined) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Unknown profile or model.', [
        { field: 'profileId', message: 'profile or model not found' },
      ]);
    }
    return created;
  }
}
