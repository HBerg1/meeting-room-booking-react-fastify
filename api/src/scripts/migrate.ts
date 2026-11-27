import { createDb, requireDatabaseUrl } from '../db/client.ts';
import { runMigrations } from '../db/migrate.ts';

const { db, pool } = createDb(requireDatabaseUrl());
try {
  await runMigrations(db);
  console.log('Migrations appliquées');
} finally {
  await pool.end();
}
