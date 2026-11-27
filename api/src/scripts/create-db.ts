import { requireDatabaseUrl } from '../db/client.ts';
import { ensureDatabase } from '../db/ensureDatabase.ts';

await ensureDatabase(requireDatabaseUrl());
console.log('Base de données prête');
