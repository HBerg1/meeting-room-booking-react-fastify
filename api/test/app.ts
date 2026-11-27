import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import type { Db } from '../src/db/client.ts';
import { TEST_PASSWORD } from '../src/db/seed.ts';

export const TEST_JWT_SECRET = 'secret-de-test-uniquement-0123456789abcdef';

/** Horloge figée des tests : tous les créneaux de test sont postérieurs à cet instant. */
export const TEST_NOW = new Date('2030-01-15T08:00:00Z');

/** `loginRateLimitMax` est très haut par défaut : les tests ouvrent de nombreuses sessions depuis la même adresse. */
export function buildTestApp(
  db: Db,
  now: Date = TEST_NOW,
  loginRateLimitMax = 1000,
  extra: { accountRateLimitMax?: number; trustProxy?: boolean; secureCookies?: boolean } = {},
) {
  const { trustProxy, ...deps } = extra;
  return buildApp(
    {
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => now,
      loginRateLimitMax,
      accountRateLimitMax: 1000,
      ...deps,
    },
    trustProxy === undefined ? {} : { trustProxy },
  );
}

/** Se connecte avec un compte du seed et renvoie le cookie `session` prêt pour `inject`. */
export async function loginCookie(
  app: FastifyInstance,
  email: string,
): Promise<{ session: string }> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password: TEST_PASSWORD },
  });
  const cookie = response.cookies.find((c) => c.name === 'session');
  if (!cookie) throw new Error(`Connexion impossible pour ${email}`);
  return { session: cookie.value };
}
