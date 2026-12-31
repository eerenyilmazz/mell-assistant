import type { MemoryEntryResponse } from '@mell/contracts';
import type pg from 'pg';
import type { Embedder } from '../../ai/infrastructure/ollama-embedder.js';
import type { VectorIndex } from '../application/memory.service.js';
import { CURRENT, ENTRY_COLUMNS, type EntryRow, toEntry } from './pg-memory-repository.js';

const literal = (v: readonly number[]): string => `[${v.join(',')}]`;

/** pgvector retrieval with one local embedding model (spike S4: bge-m3, 1024 dimensions). */
export class PgVectorIndex implements VectorIndex {
  constructor(
    private readonly pool: pg.Pool,
    private readonly embedder: Embedder,
  ) {}

  async search(
    profileId: string,
    scopeId: string | undefined,
    query: string,
    limit: number,
  ): Promise<MemoryEntryResponse[]> {
    const [vector] = await this.embedder.embed([query]);
    if (vector === undefined) return [];
    const { rows } = await this.pool.query<EntryRow>(
      // A subquery keeps the shared column list and the CURRENT filter unambiguous. At personal
      // scale an exact scan is fast; the HNSW index serves larger stores.
      `SELECT ${ENTRY_COLUMNS} FROM (
         SELECT m.*, e.embedding <=> $3::vector AS distance
           FROM memory_entries m
           JOIN memory_embeddings e ON e.entry_id = m.id AND e.model = $4
          WHERE m.profile_id = $1 AND ($2::uuid IS NULL OR m.scope_id = $2 OR m.scope_id IS NULL)
       ) x
       WHERE ${CURRENT}
       ORDER BY distance, id DESC
       LIMIT $5`,
      [profileId, scopeId ?? null, literal(vector), this.embedder.model, limit],
    );
    return rows.map(toEntry);
  }

  async index(entries: readonly { id: string; content: string }[]): Promise<void> {
    if (entries.length === 0) return;
    const vectors = await this.embedder.embed(entries.map((e) => e.content));
    for (const [i, e] of entries.entries()) {
      const v = vectors[i];
      if (v === undefined) continue;
      // ON CONFLICT: re-indexing with the same model replaces the vector. A delete between the
      // embed and this insert makes the FK fail; that entry is gone and needs no vector.
      await this.pool
        .query(
          `INSERT INTO memory_embeddings (entry_id, model, embedding) VALUES ($1, $2, $3::vector)
           ON CONFLICT (entry_id) DO UPDATE SET model = EXCLUDED.model, embedding = EXCLUDED.embedding, created_at = now()`,
          [e.id, this.embedder.model, literal(v)],
        )
        .catch((error: unknown) => {
          if ((error as { code?: string }).code !== '23503') throw error;
        });
    }
  }

  /** Entries without a vector for this model (written while the model was down, or new). */
  async backfill(batch = 32): Promise<number> {
    let done = 0;
    for (;;) {
      const { rows } = await this.pool.query<{ id: string; content: string }>(
        `SELECT m.id, m.content FROM memory_entries m
           LEFT JOIN memory_embeddings e ON e.entry_id = m.id AND e.model = $1
          WHERE e.entry_id IS NULL ORDER BY m.id LIMIT $2`,
        [this.embedder.model, batch],
      );
      if (rows.length === 0) return done;
      await this.index(rows);
      done += rows.length;
    }
  }
}
