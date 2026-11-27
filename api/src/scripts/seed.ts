import { parseArgs } from 'node:util';
import { createDb, requireDatabaseUrl } from '../db/client.ts';
import { seed, seedIfEmpty } from '../db/seed.ts';

const { values } = parseArgs({ options: { 'if-empty': { type: 'boolean', default: false } } });

const { db, pool } = createDb(requireDatabaseUrl());
try {
  if (values['if-empty']) {
    const applied = await seedIfEmpty(db);
    console.log(
      applied
        ? 'Seed appliqué (comptes et salles de test)'
        : "Seed ignoré : la base contient déjà des comptes (rien n'a été modifié)",
    );
  } else {
    await seed(db);
    console.log('Seed appliqué (comptes et salles de test)');
  }
} finally {
  await pool.end();
}
