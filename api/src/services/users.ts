import { z } from 'zod';
import { hashPassword } from '../auth/password.ts';
import type { Db } from '../db/client.ts';
import { pgErrorCode } from '../db/errors.ts';
import { users } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { toPublicUser, type PublicUser } from './auth.ts';

export const MIN_PASSWORD_LENGTH = 12;

export const newUserSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(1).max(100),
  role: z.enum(['user', 'admin']),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(200),
});

export type NewUserInput = z.output<typeof newUserSchema>;

/** Crée un compte (le seul moyen d'en créer en production : le seed y est refusé). Le mot de passe est haché en argon2id. */
export async function createUser(db: Db, input: NewUserInput): Promise<PublicUser> {
  const passwordHash = await hashPassword(input.password);
  try {
    const [user] = await db
      .insert(users)
      .values({ email: input.email, name: input.name, role: input.role, passwordHash })
      .returning();
    return toPublicUser(user!);
  } catch (error) {
    if (pgErrorCode(error) === '23505') {
      throw new AppError('VALIDATION_ERROR', 'Un compte existe déjà avec cet email.');
    }
    throw error;
  }
}
