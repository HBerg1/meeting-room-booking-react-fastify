import type { Db } from '../db/client.ts';
import type { User } from '../db/schema.ts';

export type SessionUser = Pick<User, 'id' | 'email' | 'name' | 'role'>;

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
  }
  interface FastifyRequest {
    currentUser: SessionUser | null;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; exp?: number };
    user: { sub: string };
  }
}
