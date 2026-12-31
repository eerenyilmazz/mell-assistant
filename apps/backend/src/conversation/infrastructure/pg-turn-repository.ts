import type { Pool } from 'pg';
import { z } from 'zod';
import type {
  ConversationContext,
  HistoryMessage,
  OpenTurnArgs,
  OpenTurnResult,
  TurnRepository,
  TurnStatus,
  TurnUsage,
} from '../domain/turn.js';

const PersonaSettings = z
  .object({ name: z.string().max(80), tone: z.string().max(200).optional() })
  .partial();

function renderPersona(settings: unknown): string | null {
  const parsed = PersonaSettings.safeParse(settings);
  if (!parsed.success || parsed.data.name === undefined) return null;
  const tone = parsed.data.tone === undefined ? '' : ` Tone: ${parsed.data.tone}.`;
  return `You are ${parsed.data.name}, a personal assistant.${tone}`;
}

export class PgTurnRepository implements TurnRepository {
  constructor(private readonly pool: Pool) {}

  async loadConversation(conversationId: string): Promise<ConversationContext | undefined> {
    const { rows } = await this.pool.query<{
      profile: string;
      profile_id: string;
      scope_id: string | null;
      provider_id: string;
      model_id: string;
      model_name: string;
      persona_id: string;
      settings: unknown;
    }>(
      `SELECT p.name AS profile, c.profile_id, c.scope_id, m.provider_id, m.id AS model_id, m.name AS model_name,
              pe.id AS persona_id, pe.settings
         FROM conversations c
         JOIN profiles p ON p.id = c.profile_id
         JOIN ai_models m ON m.id = c.model_id
         JOIN personas pe ON pe.profile_id = c.profile_id AND pe.active
        WHERE c.id = $1`,
      [conversationId],
    );
    const r = rows[0];
    if (r === undefined) return undefined;
    return {
      conversationId,
      profile: r.profile,
      profileId: r.profile_id,
      scopeId: r.scope_id,
      providerId: r.provider_id,
      modelId: r.model_id,
      modelName: r.model_name,
      personaId: r.persona_id,
      personaPrompt: renderPersona(r.settings),
    };
  }

  async openTurn(args: OpenTurnArgs): Promise<OpenTurnResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO turns (conversation_id, persona_id, correlation_id, idempotency_key)
         VALUES ($1, $2, $3, $4) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
        [args.conversationId, args.personaId, args.correlationId, args.idempotencyKey],
      );
      const turnId = inserted.rows[0]?.id;
      if (turnId !== undefined) {
        const message = await client.query<{ id: string }>(
          "INSERT INTO messages (turn_id, role, content) VALUES ($1, 'user', $2) RETURNING id",
          [turnId, args.userText],
        );
        // The first message names an untitled conversation, so the list is readable.
        await client.query(
          `UPDATE conversations
              SET title = CASE WHEN title = '' THEN left(btrim(regexp_replace($2, '\\s+', ' ', 'g')), 60) ELSE title END,
                  updated_at = now()
            WHERE id = $1`,
          [args.conversationId, args.userText],
        );
        await client.query('COMMIT');
        const messageId = message.rows[0]?.id;
        if (messageId === undefined) throw new Error('message insert returned no id');
        return { kind: 'opened', turnId, messageId };
      }
      await client.query('ROLLBACK');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    const { rows } = await this.pool.query<{
      id: string;
      status: TurnStatus;
      user_text: string | null;
      assistant_text: string | null;
    }>(
      `SELECT t.id, t.status,
              (SELECT content FROM messages WHERE turn_id = t.id AND role = 'user' LIMIT 1) AS user_text,
              (SELECT content FROM messages WHERE turn_id = t.id AND role = 'assistant' LIMIT 1) AS assistant_text
         FROM turns t WHERE t.idempotency_key = $1`,
      [args.idempotencyKey],
    );
    const row = rows[0];
    if (row === undefined) throw new Error('idempotency key vanished');
    return {
      kind: 'existing',
      turn: {
        id: row.id,
        status: row.status,
        userText: row.user_text ?? '',
        assistantText: row.assistant_text,
      },
    };
  }

  async history(conversationId: string, limit: number): Promise<HistoryMessage[]> {
    const { rows } = await this.pool.query<HistoryMessage>(
      `SELECT role, content, tainted FROM (
         SELECT m.role, m.content, m.tainted, t.started_at, m.created_at
           FROM messages m JOIN turns t ON t.id = m.turn_id
          WHERE t.conversation_id = $1 AND t.status = 'completed' AND m.role IN ('user', 'assistant')
          ORDER BY t.started_at DESC, m.created_at DESC LIMIT $2
       ) recent ORDER BY started_at, created_at`,
      [conversationId, limit],
    );
    return rows;
  }

  async complete(args: {
    turnId: string;
    modelId: string;
    assistantText: string;
    tainted: boolean;
    taintSources: readonly string[];
    usage: TurnUsage;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "INSERT INTO messages (turn_id, role, content, tainted) VALUES ($1, 'assistant', $2, $3)",
        [args.turnId, args.assistantText, args.tainted],
      );
      await client.query(
        // Cost from the model's prices; a model without prices costs 0 (free or local).
        `INSERT INTO model_usage_logs (turn_id, model_id, input_tokens, output_tokens, ttft_ms, total_ms, cost)
         SELECT $1::uuid, $2::uuid, $3::int, $4::int, $5::int, $6::int,
                ($3::int * coalesce(m.input_usd_per_mtok, 0)
                  + $4::int * coalesce(m.output_usd_per_mtok, 0)) / 1000000
           FROM ai_models m WHERE m.id = $2::uuid`,
        [
          args.turnId,
          args.modelId,
          args.usage.inputTokens,
          args.usage.outputTokens,
          args.usage.ttftMs,
          args.usage.totalMs,
        ],
      );
      await client.query(
        "UPDATE turns SET status = 'completed', finished_at = now(), tainted = $2, taint_sources = $3 WHERE id = $1",
        [args.turnId, args.tainted, JSON.stringify(args.taintSources)],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async finish(turnId: string, status: 'cancelled' | 'failed'): Promise<void> {
    await this.pool.query(
      "UPDATE turns SET status = $2, finished_at = now() WHERE id = $1 AND status = 'in_progress'",
      [turnId, status],
    );
  }

  async markInterrupted(): Promise<number> {
    const res = await this.pool.query(
      "UPDATE turns SET status = 'interrupted', finished_at = now() WHERE status = 'in_progress'",
    );
    return res.rowCount ?? 0;
  }
}
