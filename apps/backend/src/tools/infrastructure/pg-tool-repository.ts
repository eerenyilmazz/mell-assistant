import type { Pool } from 'pg';
import type { ToolResponse } from '@mell/contracts';
import type { StoredTool, ToolDefinition, ToolStatus } from '../domain/tool-definition.js';
import type { ToolRepository } from '../domain/tool-repository.js';

interface Row {
  id: string;
  device_id: string;
  name: string;
  status: ToolStatus;
  definition_hash: string | null;
  pending_hash: string;
  pending_definition: Record<string, unknown>;
  approved_at: string | null;
}

const COLUMNS = `id, device_id, name, status, definition_hash, pending_hash, pending_definition,
  to_char(approved_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS approved_at`;

const toResponse = (r: Row): ToolResponse => ({
  id: r.id,
  deviceId: r.device_id,
  name: r.name,
  status: r.status,
  approvedHash: r.definition_hash,
  pendingHash: r.pending_hash,
  pendingDefinition: r.pending_definition,
  approvedAt: r.approved_at,
});

export class PgToolRepository implements ToolRepository {
  constructor(private readonly pool: Pool) {}

  async ensureDevice(name: string): Promise<string> {
    const { rows } = await this.pool.query<{ id: string }>(
      `INSERT INTO devices (user_id, name)
         SELECT id, $1 FROM users ORDER BY created_at LIMIT 1
       ON CONFLICT (user_id, name) DO UPDATE SET last_seen_at = now()
       RETURNING id`,
      [name],
    );
    const id = rows[0]?.id;
    if (id === undefined) throw new Error('no owner user: run first-start defaults');
    return id;
  }

  async stored(deviceId: string): Promise<StoredTool[]> {
    const { rows } = await this.pool.query<Row>(
      `SELECT ${COLUMNS} FROM tool_definitions WHERE device_id = $1`,
      [deviceId],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      status: r.status,
      definitionHash: r.definition_hash,
    }));
  }

  async record(
    deviceId: string,
    definition: ToolDefinition,
    hash: string,
    status: ToolStatus,
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO tool_definitions (device_id, name, pending_hash, pending_definition, status)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (device_id, name) DO UPDATE
         SET pending_hash = EXCLUDED.pending_hash,
             pending_definition = EXCLUDED.pending_definition,
             status = EXCLUDED.status`,
      [deviceId, definition.name, hash, JSON.stringify(definition), status],
    );
  }

  async list(): Promise<ToolResponse[]> {
    const { rows } = await this.pool.query<Row>(
      `SELECT ${COLUMNS} FROM tool_definitions ORDER BY name`,
    );
    return rows.map(toResponse);
  }

  async approve(id: string, hash: string): Promise<ToolResponse | undefined> {
    const { rows } = await this.pool.query<Row>(
      `UPDATE tool_definitions
          SET definition_hash = pending_hash, definition = pending_definition,
              status = 'active', approved_at = now()
        WHERE id = $1 AND pending_hash = $2 AND status IN ('pending', 'disabled')
        RETURNING ${COLUMNS}`,
      [id, hash],
    );
    const row = rows[0];
    return row === undefined ? undefined : toResponse(row);
  }

  async exists(id: string): Promise<boolean> {
    const r = await this.pool.query('SELECT 1 FROM tool_definitions WHERE id = $1', [id]);
    return (r.rowCount ?? 0) > 0;
  }
}
