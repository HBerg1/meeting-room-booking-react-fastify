import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp } from '../../test/app.ts';
import { openTestDb } from '../../test/db.ts';
import { seed, TEST_PASSWORD } from '../db/seed.ts';
import { requireAuth, requireRole } from '../http/auth.ts';

const client = await openTestDb();
const { db } = client;
const app = buildTestApp(db);

// Route réservée aux admins, ajoutée seulement pour tester les gardes (les vraies routes arrivent en C5).
app.get('/api/_test/admin-only', { preHandler: [requireAuth, requireRole('admin')] }, async () => ({
  ok: true,
}));
app.get('/api/_test/any-user', { preHandler: [requireAuth] }, async (request) => ({
  email: request.currentUser?.email,
}));

app.get('/api/_test/boom', async () => {
  throw new Error('détail interne confidentiel');
});

afterAll(async () => {
  await app.close();
  await client.pool.end();
});
beforeEach(() => seed(db));

async function login(email: string, password = TEST_PASSWORD) {
  return app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password } });
}

async function sessionCookie(email: string): Promise<string> {
  const response = await login(email);
  const cookie = response.cookies.find((c) => c.name === 'session');
  if (!cookie) throw new Error('Cookie de session absent');
  return cookie.value;
}

describe('POST /api/auth/login', () => {
  it('connecte un utilisateur, renvoie son profil sans le hash et pose un cookie de session sécurisé', async () => {
    const response = await login('bob@example.test');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: 2,
      email: 'bob@example.test',
      name: 'Bob Martin',
      role: 'user',
    });
    expect(response.body).not.toContain('argon2');
    expect(response.body.toLowerCase()).not.toContain('password');

    const cookie = response.cookies.find((c) => c.name === 'session');
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 8 * 3600 });
    expect(cookie?.secure).toBeFalsy(); // `secure` n'est activé qu'en production
    const claims = app.jwt.decode<{ sub: string }>(cookie!.value);
    expect(claims?.sub).toBe('2');
  });

  it("ignore la casse et les espaces autour de l'email", async () => {
    const response = await login('  BOB@Example.TEST ');
    expect(response.statusCode).toBe(200);
    expect(response.json().email).toBe('bob@example.test');
  });

  it('renvoie le rôle admin pour le compte administrateur', async () => {
    const response = await login('admin@example.test');
    expect(response.json().role).toBe('admin');
  });

  it('refuse un mauvais mot de passe et un email inconnu avec la même réponse (401)', async () => {
    const wrongPassword = await login('bob@example.test', 'mauvais');
    const unknownEmail = await login('personne@example.test');
    expect(wrongPassword.statusCode).toBe(401);
    expect(unknownEmail.statusCode).toBe(401);
    expect(wrongPassword.json()).toEqual(unknownEmail.json());
    expect(wrongPassword.json()).toEqual({
      error: { code: 'UNAUTHENTICATED', message: 'Email ou mot de passe incorrect.' },
    });
    expect(wrongPassword.cookies.find((c) => c.name === 'session')).toBeUndefined();
  });

  it.each([
    ['mot de passe manquant', { email: 'bob@example.test' }],
    ['email manquant', { password: 'x' }],
    ['email invalide', { email: 'pas-un-email', password: 'x' }],
    ['mot de passe vide', { email: 'bob@example.test', password: '' }],
    ['mot de passe trop long', { email: 'bob@example.test', password: 'x'.repeat(201) }],
    ['corps absent', undefined],
  ])('refuse : %s (400 VALIDATION_ERROR)', async (_name, payload) => {
    const response = await app.inject({ method: 'POST', url: '/api/auth/login', payload });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(typeof response.json().error.message).toBe('string');
    expect(Array.isArray(response.json().error.details.issues)).toBe(true);
  });

  it("refuse un JSON mal formé au format d'erreur uniforme (400)", async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{pas du json',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });
});

describe('cookie de session en production', () => {
  it("est marqué Secure quand l'API est configurée pour la production", async () => {
    const production = buildTestApp(db, undefined, 1000, { secureCookies: true });
    try {
      const response = await production.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'bob@example.test', password: TEST_PASSWORD },
      });
      expect(response.cookies.find((c) => c.name === 'session')).toMatchObject({
        secure: true,
        httpOnly: true,
        sameSite: 'Lax',
      });
    } finally {
      await production.close();
    }
  });
});

describe('GET /api/auth/me', () => {
  it("renvoie l'utilisateur connecté", async () => {
    const token = await sessionCookie('chloe@example.test');
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      cookies: { session: token },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: 3,
      email: 'chloe@example.test',
      name: 'Chloé Durand',
      role: 'user',
    });
  });

  it('refuse sans cookie (401 UNAUTHENTICATED)', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHENTICATED');
  });

  it('refuse un jeton falsifié ou signé avec un autre secret', async () => {
    const token = await sessionCookie('bob@example.test');
    const tampered = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');
    for (const bad of [tampered, 'n-importe-quoi']) {
      const response = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        cookies: { session: bad },
      });
      expect(response.statusCode).toBe(401);
    }
  });

  it('refuse un jeton expiré', async () => {
    const expired = app.jwt.sign({ sub: '2', exp: Math.floor(Date.now() / 1000) - 10 });
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      cookies: { session: expired },
    });
    expect(response.statusCode).toBe(401);
  });

  it("refuse un jeton valide dont l'utilisateur n'existe plus", async () => {
    const orphan = app.jwt.sign({ sub: '9999' });
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      cookies: { session: orphan },
    });
    expect(response.statusCode).toBe(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('répond 204 et efface le cookie de session', async () => {
    const token = await sessionCookie('bob@example.test');
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { session: token },
    });
    expect(response.statusCode).toBe(204);
    const cookie = response.cookies.find((c) => c.name === 'session');
    expect(cookie?.value).toBe('');
    expect(cookie?.expires?.getTime()).toBeLessThan(Date.now());
  });

  it('est accepté même sans session (idempotent)', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/auth/logout' });
    expect(response.statusCode).toBe(204);
  });
});

describe('gardes requireAuth et requireRole', () => {
  it('401 sans session', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/_test/admin-only' });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHENTICATED');
  });

  it('403 FORBIDDEN pour un utilisateur simple sur une route admin', async () => {
    const token = await sessionCookie('bob@example.test');
    const response = await app.inject({
      method: 'GET',
      url: '/api/_test/admin-only',
      cookies: { session: token },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('FORBIDDEN');
  });

  it("200 pour l'admin sur une route admin", async () => {
    const token = await sessionCookie('admin@example.test');
    const response = await app.inject({
      method: 'GET',
      url: '/api/_test/admin-only',
      cookies: { session: token },
    });
    expect(response.statusCode).toBe(200);
  });

  it('un utilisateur simple accède aux routes réservées aux connectés', async () => {
    const token = await sessionCookie('bob@example.test');
    const response = await app.inject({
      method: 'GET',
      url: '/api/_test/any-user',
      cookies: { session: token },
    });
    expect(response.json()).toEqual({ email: 'bob@example.test' });
  });

  it("applique le rôle actuel en base, pas celui qu'avait le jeton", async () => {
    const token = await sessionCookie('admin@example.test');
    await seed(db); // remet les comptes à zéro : mêmes ids, rôles inchangés
    const { users } = await import('../db/schema.ts');
    const { eq } = await import('drizzle-orm');
    await db.update(users).set({ role: 'user' }).where(eq(users.email, 'admin@example.test'));
    const response = await app.inject({
      method: 'GET',
      url: '/api/_test/admin-only',
      cookies: { session: token },
    });
    expect(response.statusCode).toBe(403);
  });
});

describe("format d'erreur uniforme", () => {
  it('une route inconnue renvoie 404 NOT_FOUND au format uniforme', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/inconnue' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Ressource introuvable.' },
    });
  });

  it('une erreur inattendue renvoie 500 sans divulguer le détail interne', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/_test/boom' });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Erreur interne du serveur.' },
    });
    expect(response.body).not.toContain('confidentiel');
  });

  it('GET /api/health reste public', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.json()).toEqual({ status: 'ok' });
  });
});
