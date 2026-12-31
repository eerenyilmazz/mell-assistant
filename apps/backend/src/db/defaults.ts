import type { Pool } from 'pg';

/**
 * First run: one owner, the `personal` and `work` profiles (ADR 0019) with an active persona each,
 * and a local Ollama
 * provider (data tier `local`) so the UI has something to pick. Idempotent; never overwrites.
 */
export async function ensureDefaults(
  pool: Pool,
  ollamaUrl = 'http://127.0.0.1:11434',
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "INSERT INTO users (username) SELECT 'owner' WHERE NOT EXISTS (SELECT 1 FROM users)",
    );
    await client.query(
      `INSERT INTO profiles (user_id, name)
       SELECT u.id, 'personal' FROM users u
        WHERE NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = u.id AND name = 'personal')
        ORDER BY u.created_at LIMIT 1`,
    );
    // `work` keeps its own memory, conversations and packs; cloud models stay off for it unless a
    // provider is allowed for work (ADR 0019, 0022).
    await client.query(
      `INSERT INTO profiles (user_id, name)
       SELECT u.id, 'work' FROM users u
        WHERE NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = u.id AND name = 'work')
        ORDER BY u.created_at LIMIT 1`,
    );
    await client.query(
      `INSERT INTO personas (profile_id, version, active, settings)
       SELECT p.id, 1, true, '{"name":"Mell"}'::jsonb FROM profiles p
        WHERE NOT EXISTS (SELECT 1 FROM personas WHERE profile_id = p.id)`,
    );
    await client.query(
      `INSERT INTO ai_providers (adapter, base_url, cost_tier, data_tier)
       SELECT 'ollama', $1, 'free', 'local' WHERE NOT EXISTS (SELECT 1 FROM ai_providers)`,
      [ollamaUrl],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
