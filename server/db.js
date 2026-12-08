import pg from 'pg';
import { readFile } from 'node:fs/promises';

export const makePool = connectionString => new pg.Pool({ connectionString });
export async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
export async function migrate(pool) {
  const sql = await readFile(new URL('./migrations/001-initial.sql', import.meta.url), 'utf8');
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(61012026)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY)');
    const applied = await client.query('SELECT 1 FROM schema_migrations WHERE version=1');
    if (!applied.rowCount) {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations VALUES (1)');
    }
  });
}
