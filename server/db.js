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
  const files = ['001-initial.sql','002-restrict-data-api.sql','003-bonus-features.sql'];
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(61012026)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY)');
    const {rows} = await client.query('SELECT version FROM schema_migrations');
    const applied = new Set(rows.map(row => row.version));
    for (const [index,file] of files.entries()) {
      const version = index+1;
      if (applied.has(version)) continue;
      const sql = await readFile(new URL('./migrations/'+file, import.meta.url),'utf8');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations VALUES ($1)',[version]);
    }
  });
}
