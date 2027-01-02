import type { Pool } from 'pg';
import type {
  MemoryExportEntry,
  CreateMemoryEntryRequest,
  CreateMemoryScopeRequest,
  MemoryEntryResponse,
  MemoryScopeResponse,
} from '@mell/contracts';
import { MANUAL, type MemoryOrigin, type MemoryRepository } from '../domain/memory.js';

const TS = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;
const ts = (c: string): string => `to_char(${c} AT TIME ZONE 'UTC', ${TS})`;
export const ENTRY_COLUMNS = `id, profile_id, scope_id, memory_type, content, sensitivity,
  is_confirmed, origin_tainted,
  ${ts('valid_from')} AS valid_from, ${ts('valid_until')} AS valid_until,
  superseded_by, ${ts('created_at')} AS created_at`;

export interface EntryRow {
  id: string;
  profile_id: string;
  scope_id: string | null;
  memory_type: MemoryEntryResponse['memoryType'];
  content: string;
  sensitivity: MemoryEntryResponse['sensitivity'];
  is_confirmed: boolean;
  origin_tainted: boolean;
  valid_from: string;
  valid_until: string | null;
  superseded_by: string | null;
  created_at: string;
}

export const toEntry = (r: EntryRow): MemoryEntryResponse => ({
  id: r.id,
  profileId: r.profile_id,
  scopeId: r.scope_id,
  memoryType: r.memory_type,
  content: r.content,
  sensitivity: r.sensitivity,
  confirmed: r.is_confirmed,
  originTainted: r.origin_tainted,
  validFrom: r.valid_from,
  validUntil: r.valid_until,
  supersededBy: r.superseded_by,
  createdAt: r.created_at,
});

// Only confirmed facts are listed or retrieved; candidates wait for review (PLAN 10.3).
export const CURRENT =
  'is_confirmed AND superseded_by IS NULL AND (valid_until IS NULL OR valid_until > now())';

export class PgMemoryRepository implements MemoryRepository {
  constructor(private readonly pool: Pool) {}

  async scopes(profileId: string): Promise<MemoryScopeResponse[]> {
    const { rows } = await this.pool.query<{
      id: string;
      profile_id: string;
      name: string;
      created_at: string;
    }>(
      `SELECT id, profile_id, name, ${ts('created_at')} AS created_at
         FROM memory_scopes WHERE profile_id = $1 ORDER BY name`,
      [profileId],
    );
    return rows.map((r) => ({
      id: r.id,
      profileId: r.profile_id,
      name: r.name,
      createdAt: r.created_at,
    }));
  }

  async createScope(
    input: CreateMemoryScopeRequest,
  ): Promise<MemoryScopeResponse | undefined | 'duplicate'> {
    try {
      const { rows } = await this.pool.query<{ id: string; created_at: string }>(
        `INSERT INTO memory_scopes (profile_id, name)
           SELECT id, $2 FROM profiles WHERE id = $1
         RETURNING id, ${ts('created_at')} AS created_at`,
        [input.profileId, input.name],
      );
      const row = rows[0];
      return row === undefined
        ? undefined
        : { id: row.id, profileId: input.profileId, name: input.name, createdAt: row.created_at };
    } catch (e) {
      if ((e as { code?: string }).code === '23505') return 'duplicate';
      throw e;
    }
  }

  async entries(profileId: string, scopeId: string | undefined): Promise<MemoryEntryResponse[]> {
    const { rows } =
      scopeId === undefined
        ? await this.pool.query<EntryRow>(
            `SELECT ${ENTRY_COLUMNS} FROM memory_entries
              WHERE profile_id = $1 AND ${CURRENT} ORDER BY created_at DESC, id DESC`,
            [profileId],
          )
        : await this.pool.query<EntryRow>(
            `SELECT ${ENTRY_COLUMNS} FROM memory_entries
              WHERE profile_id = $1 AND (scope_id = $2 OR scope_id IS NULL) AND ${CURRENT}
              ORDER BY created_at DESC, id DESC`,
            [profileId, scopeId],
          );
    return rows.map(toEntry);
  }

  async create(
    input: CreateMemoryEntryRequest,
    origin: MemoryOrigin = MANUAL,
  ): Promise<MemoryEntryResponse | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // The profile must exist and the scope must belong to it.
      const { rows } = await client.query<EntryRow>(
        `INSERT INTO memory_entries
           (profile_id, scope_id, memory_type, content, sensitivity, is_confirmed, origin_tainted)
           SELECT p.id, $2::uuid, $3, $4, $5, $6, $7 FROM profiles p
            WHERE p.id = $1
              AND ($2::uuid IS NULL OR EXISTS
                   (SELECT 1 FROM memory_scopes s WHERE s.id = $2 AND s.profile_id = p.id))
         RETURNING ${ENTRY_COLUMNS}`,
        [
          input.profileId,
          input.scopeId,
          input.memoryType,
          input.content,
          input.sensitivity,
          origin.confirmed,
          origin.tainted,
        ],
      );
      const row = rows[0];
      if (row !== undefined) {
        await client.query(
          'INSERT INTO memory_sources (memory_entry_id, source_type, source_ref) VALUES ($1, $2, $3)',
          [row.id, origin.sourceType, origin.sourceRef ?? null],
        );
      }
      await client.query('COMMIT');
      return row === undefined ? undefined : toEntry(row);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async supersede(id: string, content: string): Promise<MemoryEntryResponse | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const old = await client.query<{
        profile_id: string;
        scope_id: string | null;
        memory_type: string;
        sensitivity: string;
      }>(
        `SELECT profile_id, scope_id, memory_type, sensitivity FROM memory_entries
          WHERE id = $1 AND ${CURRENT} FOR UPDATE`,
        [id],
      );
      const o = old.rows[0];
      if (o === undefined) {
        await client.query('ROLLBACK');
        return undefined;
      }
      const { rows } = await client.query<EntryRow>(
        `INSERT INTO memory_entries (profile_id, scope_id, memory_type, content, sensitivity)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${ENTRY_COLUMNS}`,
        [o.profile_id, o.scope_id, o.memory_type, content, o.sensitivity],
      );
      const created = rows[0];
      if (created === undefined) throw new Error('insert returned no row');
      await client.query(
        'UPDATE memory_entries SET superseded_by = $2, valid_until = now(), updated_at = now() WHERE id = $1',
        [id, created.id],
      );
      await client.query(
        "INSERT INTO memory_sources (memory_entry_id, source_type, source_ref) VALUES ($1, 'manual', $2)",
        [created.id, id],
      );
      await client.query('COMMIT');
      return toEntry(created);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async searchText(
    profileId: string,
    scopeId: string | undefined,
    query: string,
    limit: number,
  ): Promise<MemoryEntryResponse[]> {
    // Any stemmed term may match (a question shares only some words with the fact); entries that
    // match more terms rank first. The lexemes are already stemmed, so 'simple' only joins them.
    const { rows } = await this.pool.query<EntryRow>(
      `WITH q AS (
         SELECT to_tsquery('simple', coalesce(string_agg(quote_literal(l), ' | '), '')) AS tsq
           FROM unnest(tsvector_to_array(to_tsvector('turkish', $3))) AS l
       )
       SELECT ${ENTRY_COLUMNS} FROM memory_entries, q
        WHERE profile_id = $1 AND is_confirmed AND ${CURRENT}
          AND ($2::uuid IS NULL OR scope_id = $2 OR scope_id IS NULL)
          AND content_tsv @@ q.tsq
        ORDER BY ts_rank_cd(content_tsv, q.tsq) DESC, id DESC
        LIMIT $4`,
      [profileId, scopeId ?? null, query, limit],
    );
    return rows.map(toEntry);
  }

  async byStatus(
    profileId: string,
    status: 'candidate' | 'superseded',
  ): Promise<MemoryEntryResponse[]> {
    const where =
      status === 'candidate'
        ? 'NOT is_confirmed AND superseded_by IS NULL'
        : 'superseded_by IS NOT NULL';
    const { rows } = await this.pool.query<EntryRow>(
      `SELECT ${ENTRY_COLUMNS} FROM memory_entries
        WHERE profile_id = $1 AND ${where} ORDER BY created_at DESC, id DESC`,
      [profileId],
    );
    return rows.map(toEntry);
  }

  async known(profileId: string, content: string): Promise<boolean> {
    const plain = (c: string): string =>
      `btrim(lower(regexp_replace(${c}, '[[:space:][:punct:]]+', ' ', 'g')))`;
    const { rowCount } = await this.pool.query(
      `SELECT 1 FROM memory_entries
        WHERE profile_id = $1 AND ${plain('content')} = ${plain('$2')} LIMIT 1`,
      [profileId, content],
    );
    return (rowCount ?? 0) > 0;
  }

  async confirm(id: string): Promise<MemoryEntryResponse | undefined> {
    const { rows } = await this.pool.query<EntryRow>(
      `UPDATE memory_entries SET is_confirmed = true, updated_at = now()
        WHERE id = $1 AND NOT is_confirmed AND superseded_by IS NULL
        RETURNING ${ENTRY_COLUMNS}`,
      [id],
    );
    const row = rows[0];
    return row === undefined ? undefined : toEntry(row);
  }

  async exportAll(profileId: string): Promise<MemoryExportEntry[]> {
    const { rows } = await this.pool.query<
      EntryRow & { scope_name: string | null; sources: MemoryExportEntry['sources'] | null }
    >(
      `SELECT m.*, s.name AS scope_name,
              (SELECT json_agg(json_build_object(
                        'type', src.source_type, 'ref', src.source_ref,
                        'createdAt', ${ts('src.created_at')}) ORDER BY src.created_at)
                 FROM memory_sources src WHERE src.memory_entry_id = m.id) AS sources
         FROM (SELECT ${ENTRY_COLUMNS} FROM memory_entries WHERE profile_id = $1) m
         LEFT JOIN memory_scopes s ON s.id = m.scope_id
        ORDER BY m.created_at, m.id`,
      [profileId],
    );
    return rows.map((r) => ({ ...toEntry(r), scopeName: r.scope_name, sources: r.sources ?? [] }));
  }

  async remove(id: string): Promise<boolean> {
    // Sources and every superseded version go with it (ON DELETE CASCADE).
    const r = await this.pool.query('DELETE FROM memory_entries WHERE id = $1', [id]);
    return (r.rowCount ?? 0) > 0;
  }
}
