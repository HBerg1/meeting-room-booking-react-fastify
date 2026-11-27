import { eq } from 'drizzle-orm';
import { hashPassword, verifyPassword } from '../auth/password.ts';
import type { Db } from '../db/client.ts';
import { users, type User } from '../db/schema.ts';
import { AppError } from '../errors.ts';

export type PublicUser = Pick<User, 'id' | 'email' | 'name' | 'role'>;

export function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

// Hachage factice : permet de faire le même travail quand l'email est inconnu, pour ne pas révéler
// par le temps de réponse quels comptes existent.
let dummyHash: Promise<string> | undefined;

/** Vérifie email + mot de passe. Même erreur pour un email inconnu et un mauvais mot de passe. */
export async function authenticateUser(db: Db, email: string, password: string): Promise<User> {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  const hash = user?.passwordHash ?? (await (dummyHash ??= hashPassword('mot-de-passe-factice')));
  const valid = await verifyPassword(hash, password);
  if (!user || !valid) {
    throw new AppError('UNAUTHENTICATED', 'Email ou mot de passe incorrect.');
  }
  return user;
}
