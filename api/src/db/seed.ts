import { count, sql } from 'drizzle-orm';
import { hashPassword } from '../auth/password.ts';
import type { Db } from './client.ts';
import { rooms, users } from './schema.ts';

// Comptes de TEST uniquement (jamais de vraies données). Mot de passe commun, public par construction.
export const TEST_PASSWORD = 'mot-de-passe-de-test';

export const SEED_USERS = [
  { email: 'admin@example.test', name: 'Alice Admin', role: 'admin' },
  { email: 'bob@example.test', name: 'Bob Martin', role: 'user' },
  { email: 'chloe@example.test', name: 'Chloé Durand', role: 'user' },
] as const;

export const SEED_ROOMS = [
  { name: 'Salle Atlas', capacity: 8 },
  { name: 'Salle Borealis', capacity: 4 },
  { name: 'Salle Cassiopée', capacity: 12 },
] as const;

/** Remet la base dans un état connu : vide les tables puis insère les comptes et salles de test. */
export async function seed(db: Db): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Le seed efface les données : refusé en production');
  }
  const passwordHash = await hashPassword(TEST_PASSWORD);
  await db.transaction(async (tx) => {
    await tx.execute(sql`TRUNCATE TABLE bookings, rooms, users RESTART IDENTITY CASCADE`);
    await tx.insert(users).values(SEED_USERS.map((u) => ({ ...u, passwordHash })));
    await tx.insert(rooms).values([...SEED_ROOMS]);
  });
}

/**
 * Seed idempotent pour l'installation : ne fait rien (et ne supprime rien) si la base contient déjà au moins un compte.
 * @returns `true` si le seed a été appliqué, `false` s'il a été ignoré.
 */
export async function seedIfEmpty(db: Db): Promise<boolean> {
  const [existing] = await db.select({ total: count() }).from(users);
  if (existing && existing.total > 0) return false;
  await seed(db);
  return true;
}
