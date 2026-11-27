import { eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { users, type User } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import './types.ts';

export const SESSION_COOKIE = 'session';

/**
 * Garde : exige une session valide. Recharge l'utilisateur depuis la base à chaque requête, donc un
 * compte supprimé ou un rôle modifié est pris en compte immédiatement (le jeton ne porte que l'identifiant).
 */
export async function requireAuth(request: FastifyRequest): Promise<void> {
  let userId: number;
  try {
    const { sub } = await request.jwtVerify<{ sub: string }>();
    userId = Number(sub);
  } catch {
    throw new AppError('UNAUTHENTICATED', 'Authentification requise.');
  }
  if (!Number.isInteger(userId)) throw new AppError('UNAUTHENTICATED', 'Authentification requise.');

  const [user] = await request.server.db
    .select({ id: users.id, email: users.email, name: users.name, role: users.role })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) throw new AppError('UNAUTHENTICATED', 'Authentification requise.');
  request.currentUser = user;
}

/** Garde à placer APRÈS `requireAuth` : exige un rôle précis. */
export function requireRole(role: User['role']) {
  return async (request: FastifyRequest): Promise<void> => {
    if (request.currentUser?.role !== role) {
      throw new AppError('FORBIDDEN', 'Action réservée aux administrateurs.');
    }
  };
}
