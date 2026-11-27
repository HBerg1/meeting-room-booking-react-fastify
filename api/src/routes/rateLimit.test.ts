import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp } from '../../test/app.ts';
import { openTestDb } from '../../test/db.ts';
import { seed, TEST_PASSWORD } from '../db/seed.ts';

const client = await openTestDb();
const { db } = client;
const MAX = 3;
const app = buildTestApp(db, undefined, MAX);
afterAll(async () => {
  await app.close();
  await client.pool.end();
});
beforeEach(() => seed(db));

const attempt = (password: string, remoteAddress = '10.0.0.1') =>
  app.inject({
    method: 'POST',
    url: '/api/auth/login',
    remoteAddress,
    payload: { email: 'bob@example.test', password },
  });

describe('limite par compte (toutes adresses confondues)', () => {
  const ACCOUNT_MAX = 3;
  const guarded = buildTestApp(db, undefined, 1000, { accountRateLimitMax: ACCOUNT_MAX });
  afterAll(() => guarded.close());

  const tryLogin = (email: string, password: string, remoteAddress: string) =>
    guarded.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress,
      payload: { email, password },
    });

  it('bloque un compte attaqué depuis des adresses différentes, même avec le bon mot de passe', async () => {
    for (let i = 0; i < ACCOUNT_MAX; i++) {
      expect((await tryLogin('bob@example.test', 'faux', `10.1.0.${i + 1}`)).statusCode).toBe(401);
    }
    const blocked = await tryLogin('bob@example.test', TEST_PASSWORD, '10.1.0.99');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.cookies.find((c) => c.name === 'session')).toBeUndefined();
  });

  it("regroupe les variantes de casse et d'espaces du même email", async () => {
    for (const email of ['chloe@example.test', ' CHLOE@example.test', 'Chloe@Example.test ']) {
      expect((await tryLogin(email, 'faux', '10.2.0.1')).statusCode).toBe(401);
    }
    expect((await tryLogin('chloe@EXAMPLE.test', TEST_PASSWORD, '10.2.0.2')).statusCode).toBe(429);
  });

  it('ne bloque pas les autres comptes, et limite aussi un email inexistant (aucune fuite)', async () => {
    for (let i = 0; i < ACCOUNT_MAX; i++)
      await tryLogin('fantome@example.test', 'faux', '10.3.0.1');
    expect((await tryLogin('fantome@example.test', 'faux', '10.3.0.2')).statusCode).toBe(429);
    expect((await tryLogin('admin@example.test', TEST_PASSWORD, '10.3.0.3')).statusCode).toBe(200);
  });
});

describe('trustProxy', () => {
  const forwarded = (app: ReturnType<typeof buildTestApp>, ip: string) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': ip },
      payload: { email: 'bob@example.test', password: 'faux' },
    });

  it('sans trustProxy, X-Forwarded-For est ignoré : un client ne peut pas usurper une autre adresse', async () => {
    const direct = buildTestApp(db, undefined, 2);
    try {
      expect((await forwarded(direct, '203.0.113.1')).statusCode).toBe(401);
      expect((await forwarded(direct, '203.0.113.2')).statusCode).toBe(401);
      expect((await forwarded(direct, '203.0.113.3')).statusCode).toBe(429); // même adresse réelle
    } finally {
      await direct.close();
    }
  });

  it("avec trustProxy, la limite s'applique à l'adresse réelle du client transmise par le proxy", async () => {
    const behindProxy = buildTestApp(db, undefined, 2, { trustProxy: true });
    try {
      expect((await forwarded(behindProxy, '203.0.113.1')).statusCode).toBe(401);
      expect((await forwarded(behindProxy, '203.0.113.1')).statusCode).toBe(401);
      expect((await forwarded(behindProxy, '203.0.113.1')).statusCode).toBe(429);
      expect((await forwarded(behindProxy, '203.0.113.9')).statusCode).toBe(401); // autre client, pas bloqué
    } finally {
      await behindProxy.close();
    }
  });
});

describe('limitation de débit sur POST /api/auth/login', () => {
  it('bloque une adresse après trop de tentatives, même avec le bon mot de passe', async () => {
    for (let i = 0; i < MAX; i++) expect((await attempt('faux')).statusCode).toBe(401);

    const blocked = await attempt(TEST_PASSWORD);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: 'Trop de tentatives de connexion. Réessayez dans un instant.',
        details: { retryAfterSeconds: expect.any(Number) },
      },
    });
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.cookies.find((c) => c.name === 'session')).toBeUndefined();
  });

  it('ne bloque pas les autres adresses', async () => {
    for (let i = 0; i < MAX + 1; i++) await attempt('faux', '10.0.0.2');
    expect((await attempt(TEST_PASSWORD, '10.0.0.3')).statusCode).toBe(200);
  });

  it('ne limite pas les autres routes (health, me)', async () => {
    for (let i = 0; i < MAX + 5; i++) {
      expect(
        (await app.inject({ method: 'GET', url: '/api/health', remoteAddress: '10.0.0.4' }))
          .statusCode,
      ).toBe(200);
    }
  });
});
