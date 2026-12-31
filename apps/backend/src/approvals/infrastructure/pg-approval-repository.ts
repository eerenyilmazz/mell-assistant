import type { Pool } from 'pg';
import type { ApprovalResponse } from '@mell/contracts';
import {
  differences,
  type ApprovalRepository,
  type Binding,
  type ConsumeResult,
  type NewApproval,
} from '../domain/approval.js';

const TS = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;
const COLUMNS = `id, tool_name, action_class, args, resolved_scope, reason, tainted, status,
  to_char(created_at AT TIME ZONE 'UTC', ${TS}) AS created_at,
  to_char(expires_at AT TIME ZONE 'UTC', ${TS}) AS expires_at`;

interface Row {
  id: string;
  tool_name: string;
  action_class: ApprovalResponse['actionClass'];
  args: Record<string, unknown>;
  resolved_scope: unknown;
  reason: string;
  tainted: boolean;
  status: ApprovalResponse['status'];
  created_at: string;
  expires_at: string;
}

const toResponse = (r: Row): ApprovalResponse => ({
  id: r.id,
  toolName: r.tool_name,
  actionClass: r.action_class,
  args: r.args,
  resolvedScope: r.resolved_scope,
  reason: r.reason,
  tainted: r.tainted,
  status: r.status,
  createdAt: r.created_at,
  expiresAt: r.expires_at,
});

export class PgApprovalRepository implements ApprovalRepository {
  constructor(private readonly pool: Pool) {}

  async create(a: NewApproval): Promise<ApprovalResponse> {
    const { rows } = await this.pool.query<Row>(
      `INSERT INTO approval_requests
         (turn_id, tool_definition_id, device_id, correlation_id, tool_name, args, resolved_scope,
          reason, tainted, tool_definition_hash, canonical_args_hash, scope_hash, expires_at,
          action_class, profile_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING ${COLUMNS}`,
      [
        a.turnId ?? null,
        a.toolDefinitionId,
        a.deviceId,
        a.correlationId,
        a.toolName,
        JSON.stringify(a.args),
        JSON.stringify(a.resolvedScope),
        a.reason,
        a.tainted,
        a.binding.toolDefinitionHash,
        a.binding.canonicalArgsHash,
        a.binding.scopeHash,
        a.expiresAt,
        a.actionClass,
        a.profileId ?? null,
      ],
    );
    const row = rows[0];
    if (row === undefined) throw new Error('insert returned no row');
    return toResponse(row);
  }

  async pending(): Promise<ApprovalResponse[]> {
    await this.expire();
    const { rows } = await this.pool.query<Row>(
      `SELECT ${COLUMNS} FROM approval_requests WHERE status = 'pending' ORDER BY created_at`,
    );
    return rows.map(toResponse);
  }

  async decide(id: string, decision: 'approve' | 'reject'): Promise<ApprovalResponse | undefined> {
    const { rows } = await this.pool.query<Row>(
      `UPDATE approval_requests SET status = $2, decided_at = now()
        WHERE id = $1 AND status = 'pending' AND expires_at > now()
        RETURNING ${COLUMNS}`,
      [id, decision === 'approve' ? 'approved' : 'rejected'],
    );
    const row = rows[0];
    return row === undefined ? undefined : toResponse(row);
  }

  async approved(id: string): Promise<
    | {
        toolName: string;
        args: Record<string, unknown>;
        tainted: boolean;
        profileId: string | null;
      }
    | undefined
  > {
    const { rows } = await this.pool.query<{
      tool_name: string;
      args: Record<string, unknown>;
      tainted: boolean;
      profile_id: string | null;
    }>(
      `SELECT tool_name, args, tainted, profile_id FROM approval_requests
        WHERE id = $1 AND status = 'approved' AND expires_at > now()`,
      [id],
    );
    const row = rows[0];
    return row === undefined
      ? undefined
      : {
          toolName: row.tool_name,
          args: row.args,
          tainted: row.tainted,
          profileId: row.profile_id,
        };
  }

  async consume(id: string, current: Binding): Promise<ConsumeResult> {
    // The single-use step: only one caller can move this row out of 'approved'.
    const { rows } = await this.pool.query<{
      tool_name: string;
      args: Record<string, unknown>;
      tool_definition_hash: string;
      canonical_args_hash: string;
      scope_hash: string;
    }>(
      `UPDATE approval_requests SET status = 'consumed', consumed_at = now()
        WHERE id = $1 AND status = 'approved' AND expires_at > now()
        RETURNING tool_name, args, tool_definition_hash, canonical_args_hash, scope_hash`,
      [id],
    );
    const row = rows[0];
    if (row === undefined) {
      const state = await this.pool.query<{ status: string; expired: boolean }>(
        'SELECT status, expires_at <= now() AS expired FROM approval_requests WHERE id = $1',
        [id],
      );
      const s = state.rows[0];
      if (s === undefined) return { kind: 'missing' };
      if (s.status === 'approved' && s.expired) return { kind: 'expired' };
      return { kind: 'not-approved' };
    }
    const fields = differences(
      {
        toolDefinitionHash: row.tool_definition_hash,
        canonicalArgsHash: row.canonical_args_hash,
        scopeHash: row.scope_hash,
      },
      current,
    );
    if (fields.length > 0) {
      await this.pool.query("UPDATE approval_requests SET status = 'mismatch' WHERE id = $1", [id]);
      return { kind: 'mismatch', fields };
    }
    return { kind: 'ok', toolName: row.tool_name, args: row.args };
  }

  async expire(): Promise<number> {
    const r = await this.pool.query(
      "UPDATE approval_requests SET status = 'expired' WHERE status IN ('pending', 'approved') AND expires_at <= now()",
    );
    return r.rowCount ?? 0;
  }
}
