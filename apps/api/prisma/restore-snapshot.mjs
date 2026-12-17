import { createDecipheriv, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import pg from 'pg';

const keyPath =
  process.env.TICKFLOW_KEY_FILE || join(homedir(), '.tickflow', 'tickflow-20261217.key');
const key = Buffer.from(readFileSync(keyPath, 'utf8').trim(), 'hex');
const data = readFileSync(new URL('./tickflow-20261217.sql.gz.enc', import.meta.url));
const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
decipher.setAuthTag(data.subarray(12, 28));
const sql = gunzipSync(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]));
const digest = createHash('sha256').update(sql).digest('hex');
if (digest !== 'e65e5d72d247b10396f8e75656e7caede51519e53b99ffd887f80771d4b1a4cb')
  throw new Error('Unexpected snapshot');
console.log('Verified the encrypted TickFlow snapshot.');
if (process.argv[2] === '--restore') {
  const connectionString = process.env.DATABASE_URL;
  if (
    !connectionString ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(connectionString).hostname)
  )
    throw new Error('Set DATABASE_URL to a migrated, empty local PostgreSQL database.');
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    const tables = await db.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'",
    );
    if (!tables.rows.some((r) => r.tablename === 'AssistantTurn'))
      throw new Error('Run Prisma migrations first.');
    for (const { tablename } of tables.rows) {
      if (
        (await db.query('SELECT 1 FROM public.' + pg.escapeIdentifier(tablename) + ' LIMIT 1'))
          .rowCount
      )
        throw new Error('Target database is not empty.');
    }
    await db.query('SET search_path = public');
    await db.query(sql.toString('utf8'));
    console.log('Restored the TickFlow snapshot.');
  } catch {
    throw new Error('Restore failed. Check the target schema and use an empty database.');
  } finally {
    await db.end();
  }
}
