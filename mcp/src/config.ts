import { eq } from 'drizzle-orm';
import type { Db } from '@booking/api/db/client.ts';
import { users } from '@booking/api/db/schema.ts';

/** Résout l'utilisateur fixe du serveur MCP ; échoue explicitement s'il n'existe pas. */
export async function resolveUserId(db: Db, email: string | undefined): Promise<number> {
  if (!email) throw new Error("MCP_USER_EMAIL n'est pas défini (voir .env.example)");
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!user) throw new Error(`Aucun utilisateur avec l'email MCP_USER_EMAIL (${email})`);
  return user.id;
}
