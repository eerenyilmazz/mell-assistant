import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { ActivityResponse } from '@mell/contracts';
import {
  assertContentFree,
  type ActivityLog,
  type EventType,
  type Payload,
} from '../domain/activity.js';

interface Row {
  id: string;
  correlation_id: string;
  event_type: string;
  payload: ActivityResponse['payload'];
  created_at: string;
}

export class PgActivityLog implements ActivityLog {
  constructor(private readonly pool: Pool) {}

  async record(type: EventType, payload: Payload, correlationId = randomUUID()): Promise<void> {
    assertContentFree(type, payload);
    await this.pool.query(
      'INSERT INTO activity_logs (correlation_id, event_type, payload) VALUES ($1, $2, $3)',
      [correlationId, type, JSON.stringify(payload)],
    );
  }

  async list(limit: number, type?: string): Promise<ActivityResponse[]> {
    const { rows } = await this.pool.query<Row>(
      `SELECT id, correlation_id, event_type, payload,
              to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
         FROM activity_logs
        WHERE $2::text IS NULL OR event_type = $2 OR event_type LIKE $2 || '.%'
        ORDER BY created_at DESC, id DESC LIMIT $1`,
      [limit, type ?? null],
    );
    return rows.map((r) => ({
      id: r.id,
      correlationId: r.correlation_id,
      eventType: r.event_type,
      payload: r.payload,
      createdAt: r.created_at,
    }));
  }
}
