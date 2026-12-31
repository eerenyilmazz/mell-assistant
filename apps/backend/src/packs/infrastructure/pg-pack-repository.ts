import type pg from 'pg';
import { PackManifest, type PackState } from '../domain/pack.js';
import type { PackRepository } from '../application/pack.service.js';

interface Row {
  manifest: unknown;
  enabled: boolean | null;
  pre_approved: boolean | null;
}

const toState = (r: Row): PackState => ({
  manifest: PackManifest.parse(r.manifest),
  enabled: r.enabled ?? false,
  preApproved: r.pre_approved ?? false,
});

export class PgPackRepository implements PackRepository {
  constructor(private readonly pool: pg.Pool) {}

  /**
   * Records the manifest Mell ships. A manifest whose hash changed (new tools or classes) turns
   * the pack off and clears pre-approval in every profile, like a changed tool definition
   * (PLAN 9.6).
   */
  async register(manifest: PackManifest, hash: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const before = await client.query<{ manifest_hash: string }>(
        'SELECT manifest_hash FROM capabilities WHERE name = $1 FOR UPDATE',
        [manifest.name],
      );
      await client.query(
        `INSERT INTO capabilities (name, version, manifest, manifest_hash)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (name) DO UPDATE SET version = EXCLUDED.version, manifest = EXCLUDED.manifest,
           manifest_hash = EXCLUDED.manifest_hash, updated_at = now()`,
        [manifest.name, manifest.version, JSON.stringify(manifest), hash],
      );
      const old = before.rows[0]?.manifest_hash;
      if (old !== undefined && old !== hash) {
        await client.query(
          `UPDATE profile_capabilities SET enabled = false, pre_approved = false, updated_at = now()
            WHERE pack_name = $1`,
          [manifest.name],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Every pack with this profile's choices; a pack the profile never touched is off. */
  async list(profileId: string): Promise<PackState[]> {
    const { rows } = await this.pool.query<Row>(
      `SELECT c.manifest, pc.enabled, pc.pre_approved
         FROM capabilities c
         LEFT JOIN profile_capabilities pc ON pc.pack_name = c.name AND pc.profile_id = $1
        ORDER BY c.name`,
      [profileId],
    );
    return rows.map(toState);
  }

  /** All profiles' states, for the in-memory snapshot. */
  async all(): Promise<Map<string, PackState[]>> {
    const { rows } = await this.pool.query<Row & { profile_id: string }>(
      `SELECT p.id AS profile_id, c.manifest, pc.enabled, pc.pre_approved
         FROM profiles p CROSS JOIN capabilities c
         LEFT JOIN profile_capabilities pc ON pc.pack_name = c.name AND pc.profile_id = p.id
        ORDER BY p.id, c.name`,
    );
    const out = new Map<string, PackState[]>();
    for (const r of rows) out.set(r.profile_id, [...(out.get(r.profile_id) ?? []), toState(r)]);
    return out;
  }

  async setState(
    profileId: string,
    name: string,
    enabled: boolean,
    preApproved: boolean,
  ): Promise<PackState | undefined> {
    const { rows } = await this.pool.query<Row>(
      `WITH up AS (
         INSERT INTO profile_capabilities (profile_id, pack_name, enabled, pre_approved)
         SELECT p.id, c.name, $3, $3 AND $4 FROM profiles p, capabilities c
          WHERE p.id = $1 AND c.name = $2
         ON CONFLICT (profile_id, pack_name) DO UPDATE
           SET enabled = EXCLUDED.enabled, pre_approved = EXCLUDED.pre_approved, updated_at = now()
         RETURNING pack_name, enabled, pre_approved
       )
       SELECT c.manifest, up.enabled, up.pre_approved FROM up JOIN capabilities c ON c.name = up.pack_name`,
      [profileId, name, enabled, preApproved],
    );
    const row = rows[0];
    return row === undefined ? undefined : toState(row);
  }
}
