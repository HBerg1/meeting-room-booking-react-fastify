import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, loginCookie } from '../../test/app.ts';
import { openTestDb } from '../../test/db.ts';
import { seed } from '../db/seed.ts';

const client = await openTestDb();
const { db } = client;
const app = buildTestApp(db);
afterAll(async () => {
  await app.close();
  await client.pool.end();
});
beforeEach(() => seed(db));

const admin = () => loginCookie(app, 'admin@example.test');
const bob = () => loginCookie(app, 'bob@example.test');
const book = async (cookies: { session: string }, roomId: number, from: string, to: string) =>
  app.inject({
    method: 'POST',
    url: '/api/bookings',
    cookies,
    payload: {
      roomId,
      startsAt: `2030-01-16T${from}:00Z`,
      endsAt: `2030-01-16T${to}:00Z`,
      title: 'Réunion',
    },
  });

describe('GET /api/rooms', () => {
  it('liste les salles triées par nom pour un utilisateur connecté', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/rooms', cookies: await bob() });
    expect(response.statusCode).toBe(200);
    expect(response.json().map((r: { name: string }) => r.name)).toEqual([
      'Salle Atlas',
      'Salle Borealis',
      'Salle Cassiopée',
    ]);
    expect(response.json()[0]).toEqual({ id: 1, name: 'Salle Atlas', capacity: 8 });
  });

  it('exige une session (401)', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/rooms' });
    expect(response.statusCode).toBe(401);
  });
});

describe('POST /api/rooms', () => {
  it('permet à un admin de créer une salle (201)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/rooms',
      cookies: await admin(),
      payload: { name: '  Salle Delta ', capacity: 6 },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ name: 'Salle Delta', capacity: 6 });
  });

  it('refuse un utilisateur simple (403) et un anonyme (401)', async () => {
    const payload = { name: 'Salle X', capacity: 4 };
    const asUser = await app.inject({
      method: 'POST',
      url: '/api/rooms',
      cookies: await bob(),
      payload,
    });
    expect(asUser.statusCode).toBe(403);
    expect(asUser.json().error.code).toBe('FORBIDDEN');
    const anonymous = await app.inject({ method: 'POST', url: '/api/rooms', payload });
    expect(anonymous.statusCode).toBe(401);
  });

  it('refuse un nom déjà pris (409 ROOM_NAME_TAKEN)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/rooms',
      cookies: await admin(),
      payload: { name: 'Salle Atlas', capacity: 3 },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('ROOM_NAME_TAKEN');
  });

  it.each([
    ['nom vide', { name: '  ', capacity: 4 }],
    ['nom trop long', { name: 'x'.repeat(61), capacity: 4 }],
    ['capacité nulle', { name: 'Ok', capacity: 0 }],
    ['capacité trop grande', { name: 'Ok', capacity: 501 }],
    ['capacité décimale', { name: 'Ok', capacity: 2.5 }],
    ['capacité en texte', { name: 'Ok', capacity: '4' }],
  ])('refuse : %s (400)', async (_n, payload) => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/rooms',
      cookies: await admin(),
      payload,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });
});

describe('PUT /api/rooms/:roomId', () => {
  it('modifie une salle (admin)', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/rooms/2',
      cookies: await admin(),
      payload: { name: 'Salle Boréale', capacity: 5 },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ id: 2, name: 'Salle Boréale', capacity: 5 });
  });

  it('refuse un utilisateur simple, une salle inconnue et un nom pris', async () => {
    const payload = { name: 'Salle Atlas', capacity: 5 };
    expect(
      (await app.inject({ method: 'PUT', url: '/api/rooms/2', cookies: await bob(), payload }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/rooms/999',
          cookies: await admin(),
          payload: { name: 'Z', capacity: 1 },
        })
      ).statusCode,
    ).toBe(404);
    const taken = await app.inject({
      method: 'PUT',
      url: '/api/rooms/2',
      cookies: await admin(),
      payload,
    });
    expect(taken.statusCode).toBe(409);
    expect(taken.json().error.code).toBe('ROOM_NAME_TAKEN');
  });

  it('refuse un identifiant invalide (400)', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/rooms/abc',
      cookies: await admin(),
      payload: { name: 'Z', capacity: 1 },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('DELETE /api/rooms/:roomId', () => {
  it('supprime une salle sans réservation (204)', async () => {
    const response = await app.inject({
      method: 'DELETE',
      url: '/api/rooms/3',
      cookies: await admin(),
    });
    expect(response.statusCode).toBe(204);
    const list = await app.inject({ method: 'GET', url: '/api/rooms', cookies: await admin() });
    expect(list.json()).toHaveLength(2);
  });

  it('refuse un utilisateur simple (403) et une salle inconnue (404)', async () => {
    expect(
      (await app.inject({ method: 'DELETE', url: '/api/rooms/3', cookies: await bob() }))
        .statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: 'DELETE', url: '/api/rooms/999', cookies: await admin() }))
        .statusCode,
    ).toBe(404);
  });

  it('refuse si la salle a des réservations à venir (409 ROOM_HAS_BOOKINGS)', async () => {
    expect((await book(await bob(), 1, '09:00', '10:00')).statusCode).toBe(201);
    const response = await app.inject({
      method: 'DELETE',
      url: '/api/rooms/1',
      cookies: await admin(),
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('ROOM_HAS_BOOKINGS');
    expect(response.json().error.details).toEqual({ bookings: 1 });
  });

  it('refuse aussi quand une réservation est en cours (409 ROOM_HAS_BOOKINGS)', async () => {
    expect((await book(await bob(), 1, '09:00', '10:00')).statusCode).toBe(201);
    const during = buildTestApp(db, new Date('2030-01-16T09:30:00Z'));
    try {
      const response = await during.inject({
        method: 'DELETE',
        url: '/api/rooms/1',
        cookies: await loginCookie(during, 'admin@example.test'),
      });
      expect(response.statusCode).toBe(409);
      expect(response.json().error.code).toBe('ROOM_HAS_BOOKINGS');
    } finally {
      await during.close();
    }
  });

  it('supprime la salle et ses réservations déjà terminées', async () => {
    expect((await book(await bob(), 1, '09:00', '10:00')).statusCode).toBe(201);
    const later = buildTestApp(db, new Date('2030-02-01T00:00:00Z'));
    try {
      const response = await later.inject({
        method: 'DELETE',
        url: '/api/rooms/1',
        cookies: await loginCookie(later, 'admin@example.test'),
      });
      expect(response.statusCode).toBe(204);
    } finally {
      await later.close();
    }
  });
});
