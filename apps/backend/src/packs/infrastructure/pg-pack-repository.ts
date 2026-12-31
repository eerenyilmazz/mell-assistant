import type pg from 'pg';
import { PackManifest, type PackState } from '../domain/pack.js';
import type { PackRepository } from '../application/pack.service.js';

interface Row {
  manifest: unknown;
  enabled: boolean;
  pre_approved: boolean;
}

const toState = (r: Row): PackState => ({
  manifest: PackManifest.parse(r.manifest),
  enabled: r.enabled,
  preApproved: r.pre_approved,
});

export class PgPackRepository implements PackRepository {
  constructor(private readonly pool: pg.Pool) {}

  /**
   * Records the manifest Mell ships. A manifest whose hash changed (new tools or classes) turns
   * the pack off and clears pre-approval, like a changed tool definition (PLAN 9.6).
   */
  async register(manifest: PackManifest, hash: string): Promise<PackState> {
    const { rows } = await this.pool.query<Row>(
      `INSERT INTO capabilities (name, version, manifest, manifest_hash)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (name) DO UPDATE SET
         version = EXCLUDED.version,
         manifest = EXCLUDED.manifest,
         manifest_hash = EXCLUDED.manifest_hash,
         enabled = capabilities.enabled AND capabilities.manifest_hash = EXCLUDED.manifest_hash,
         pre_approved = capabilities.pre_approved AND capabilities.manifest_hash = EXCLUDED.manifest_hash,
         updated_at = CASE WHEN capabilities.manifest_hash = EXCLUDED.manifest_hash
                           THEN capabilities.updated_at ELSE now() END
       RETURNING manifest, enabled, pre_approved`,
      [manifest.name, manifest.version, JSON.stringify(manifest), hash],
    );
    const row = rows[0];
    if (row === undefined) throw new Error('capability upsert returned no row');
    return toState(row);
  }

  async list(): Promise<PackState[]> {
    const { rows } = await this.pool.query<Row>(
      'SELECT manifest, enabled, pre_approved FROM capabilities ORDER BY name',
    );
    return rows.map(toState);
  }

  async setState(
    name: string,
    enabled: boolean,
    preApproved: boolean,
  ): Promise<PackState | undefined> {
    const { rows } = await this.pool.query<Row>(
      `UPDATE capabilities SET enabled = $2, pre_approved = $2 AND $3, updated_at = now()
        WHERE name = $1 RETURNING manifest, enabled, pre_approved`,
      [name, enabled, preApproved],
    );
    const row = rows[0];
    return row === undefined ? undefined : toState(row);
  }
}
