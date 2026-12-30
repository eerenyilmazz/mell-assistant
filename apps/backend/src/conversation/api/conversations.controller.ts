import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  type ConversationResponse,
  CreateConversationRequest,
  type MessageResponse,
  PageQuery,
} from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { UUID, parseBody, requireIdempotencyKey } from '../../common/idempotency.js';
import type { ConversationApi } from '../application/conversation.service.js';
import { CONVERSATIONS } from '../tokens.js';

@Controller('api/conversations')
export class ConversationsController {
  constructor(@Inject(CONVERSATIONS) private readonly conversations: ConversationApi) {}

  @Get()
  list(
    @Query() query: unknown,
  ): Promise<{ items: ConversationResponse[]; nextCursor: string | null }> {
    return this.conversations.list(parseBody(PageQuery, query));
  }

  @Get(':id/messages')
  async messages(@Param('id') id: string): Promise<{ items: MessageResponse[] }> {
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND');
    return { items: await this.conversations.messages(id) };
  }

  @Post()
  @HttpCode(201)
  create(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<ConversationResponse> {
    requireIdempotencyKey(key);
    return this.conversations.create(parseBody(CreateConversationRequest, body));
  }
}
