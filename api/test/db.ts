import { inject } from 'vitest';
import { createDb } from '../src/db/client.ts';
import { runMigrations } from '../src/db/migrate.ts';

/** Ouvre la base de test, applique les migrations et renvoie un client à fermer en fin de fichier. */
export async function openTestDb() {
  const client = createDb(inject('testDatabaseUrl'));
  await runMigrations(client.db);
  return client;
}
