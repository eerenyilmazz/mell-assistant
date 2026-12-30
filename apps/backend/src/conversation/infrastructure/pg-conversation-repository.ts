import type { Pool } from 'pg';
import type { ConversationResponse, MessageResponse } from '@mell/contracts';
import type { ConversationRepository } from '../domain/conversations.js';

// Microsecond-exact UTC text, so a cursor never skips or repeats rows with close timestamps.
const TS = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;
const COLUMNS = `id, profile_id, model_id, title,
  to_char(created_at AT TIME ZONE 'UTC', ${TS}) AS created_at,
  to_char(updated_at AT TIME ZONE 'UTC', ${TS}) AS updated_at`;

interface Row {
  id: string;
  profile_id: string;
  model_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

const toResponse = (r: Row): ConversationResponse => ({
  id: r.id,
  profileId: r.profile_id,
  modelId: r.model_id,
  title: r.title,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export class PgConversationRepository implements ConversationRepository {
  constructor(private readonly pool: Pool) {}

  async list(
    limit: number,
    cursor: { updatedAt: string; id: string } | undefined,
  ): Promise<ConversationResponse[]> {
    const { rows } =
      cursor === undefined
        ? await this.pool.query<Row>(
            `SELECT ${COLUMNS} FROM conversations ORDER BY updated_at DESC, id DESC LIMIT $1`,
            [limit],
          )
        : await this.pool.query<Row>(
            `SELECT ${COLUMNS} FROM conversations
              WHERE (updated_at, id) < ($2::timestamptz, $3::uuid)
              ORDER BY updated_at DESC, id DESC LIMIT $1`,
            [limit, cursor.updatedAt, cursor.id],
          );
    return rows.map(toResponse);
  }

  async messages(conversationId: string): Promise<MessageResponse[] | undefined> {
    const exists = await this.pool.query('SELECT 1 FROM conversations WHERE id = $1', [
      conversationId,
    ]);
    if (exists.rowCount === 0) return undefined;
    const { rows } = await this.pool.query<{
      id: string;
      turn_id: string;
      role: MessageResponse['role'];
      content: string;
      tainted: boolean;
      created_at: string;
    }>(
      `SELECT id, turn_id, role, content, tainted, created_at FROM (
         SELECT m.id, m.turn_id, m.role, m.content, m.tainted,
                to_char(m.created_at AT TIME ZONE 'UTC', ${TS}) AS created_at,
                t.started_at, m.created_at AS ts
           FROM messages m JOIN turns t ON t.id = m.turn_id
          WHERE t.conversation_id = $1
          ORDER BY t.started_at DESC, m.created_at DESC LIMIT 200
       ) recent ORDER BY started_at, ts`,
      [conversationId],
    );
    return rows.map((r) => ({
      id: r.id,
      turnId: r.turn_id,
      role: r.role,
      content: r.content,
      tainted: r.tainted,
      createdAt: r.created_at,
    }));
  }

  async create(input: {
    profileId: string;
    modelId: string;
    title: string;
  }): Promise<ConversationResponse | undefined> {
    const { rows } = await this.pool.query<Row>(
      `INSERT INTO conversations (user_id, profile_id, model_id, title)
       SELECT p.user_id, p.id, m.id, $3
         FROM profiles p, ai_models m WHERE p.id = $1 AND m.id = $2
       RETURNING ${COLUMNS}`,
      [input.profileId, input.modelId, input.title],
    );
    const row = rows[0];
    return row === undefined ? undefined : toResponse(row);
  }
}
