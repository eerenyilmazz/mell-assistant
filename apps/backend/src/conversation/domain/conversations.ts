import type { ConversationResponse, MessageResponse } from '@mell/contracts';

export interface ConversationPage {
  readonly items: ConversationResponse[];
  readonly nextCursor: string | null;
}

/** Persistence port for listing and creating conversations (single owner in v0.x). */
export interface ConversationRepository {
  /** Newest first; `cursor` is opaque and produced by a previous page. */
  list(
    limit: number,
    cursor: { updatedAt: string; id: string } | undefined,
  ): Promise<ConversationResponse[]>;
  /** Oldest first, last 200; undefined when the conversation does not exist. */
  messages(conversationId: string): Promise<MessageResponse[] | undefined>;
  /** Undefined when the profile or model does not exist. */
  create(input: {
    profileId: string;
    modelId: string;
    title: string;
  }): Promise<ConversationResponse | undefined>;
}
