import type { Pool } from 'pg';
import type { ConversationResponse } from '@mell/contracts';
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
