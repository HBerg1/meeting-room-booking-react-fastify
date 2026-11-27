import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, loginCookie } from '../../test/app.ts';
import { openTestDb } from '../../test/db.ts';
import { seed } from '../db/seed.ts';

const client = await openTestDb();
const { db } = client;
const app = buildTestApp(db); // horloge figée : 2030-01-15T08:00:00Z
afterAll(async () => {
  await app.close();
  await client.pool.end();
});
beforeEach(() => seed(db));

const bob = () => loginCookie(app, 'bob@example.test');
const chloe = () => loginCookie(app, 'chloe@example.test');
const admin = () => loginCookie(app, 'admin@example.test');
const slot = (day: string, from: string, to: string) => ({
  startsAt: `2030-01-${day}T${from}:00Z`,
  endsAt: `2030-01-${day}T${to}:00Z`,
});
const create = (
  cookies: { session: string },
  roomId: number,
  from: string,
  to: string,
  day = '16',
) =>
  app.inject({
    method: 'POST',
    url: '/api/bookings',
    cookies,
    payload: { roomId, ...slot(day, from, to), title: 'Réunion' },
  });

describe('POST /api/bookings', () => {
  it('crée une réservation (201) au format du contrat', async () => {
    const response = await create(await bob(), 1, '09:00', '10:00');
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      id: expect.any(Number),
      roomId: 1,
      userId: 2,
      userName: 'Bob Martin',
      startsAt: '2030-01-16T09:00:00.000Z',
      endsAt: '2030-01-16T10:00:00.000Z',
      title: 'Réunion',
    });
  });

  it('exige une session (401)', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/bookings', payload: {} });
    expect(response.statusCode).toBe(401);
  });

  it('refuse un chevauchement avec 409, un message clair et la réservation en conflit', async () => {
    const first = (await create(await bob(), 1, '09:00', '10:00')).json();
    const response = await create(await chloe(), 1, '09:30', '10:30');
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('BOOKING_CONFLICT');
    expect(response.json().error.message).toContain('déjà réservé');
    expect(response.json().error.details.conflict).toMatchObject({ id: first.id, roomId: 1 });
  });

  it('accepte des réservations qui se touchent', async () => {
    await create(await bob(), 1, '09:00', '10:00');
    expect((await create(await chloe(), 1, '10:00', '11:00')).statusCode).toBe(201);
  });

  it('refuse un créneau passé (400 BOOKING_IN_PAST) et hors grille (400 VALIDATION_ERROR)', async () => {
    const past = await create(await bob(), 1, '07:00', '07:30', '15');
    expect(past.statusCode).toBe(400);
    expect(past.json().error.code).toBe('BOOKING_IN_PAST');
    const offGrid = await create(await bob(), 1, '09:05', '10:00');
    expect(offGrid.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('refuse une salle inconnue (404) et des données invalides (400)', async () => {
    expect((await create(await bob(), 999, '09:00', '10:00')).statusCode).toBe(404);
    const bad = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      cookies: await bob(),
      payload: { roomId: 1, startsAt: 'demain', endsAt: '2030-01-16T10:00:00Z', title: 'x' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('refuse une date sans fuseau UTC explicite', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      cookies: await bob(),
      payload: {
        roomId: 1,
        startsAt: '2030-01-16T09:00:00',
        endsAt: '2030-01-16T10:00:00',
        title: 'x',
      },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('GET /api/rooms/:roomId/bookings (calendrier)', () => {
  const window = (from: string, to: string) =>
    `/api/rooms/1/bookings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

  it('renvoie les réservations de la salle sur la fenêtre, triées, avec le nom de leur auteur', async () => {
    await create(await chloe(), 1, '13:00', '14:00');
    await create(await bob(), 1, '09:00', '10:00');
    await create(await bob(), 2, '09:00', '10:00'); // autre salle
    await create(await bob(), 1, '09:00', '10:00', '17'); // autre jour
    const response = await app.inject({
      method: 'GET',
      url: window('2030-01-16T00:00:00Z', '2030-01-17T00:00:00Z'),
      cookies: await admin(),
    });
    expect(response.statusCode).toBe(200);
    expect(
      response.json().map((b: { userName: string; startsAt: string }) => [b.userName, b.startsAt]),
    ).toEqual([
      ['Bob Martin', '2030-01-16T09:00:00.000Z'],
      ['Chloé Durand', '2030-01-16T13:00:00.000Z'],
    ]);
  });

  it('inclut une réservation qui chevauche le bord de la fenêtre mais pas celle qui la touche', async () => {
    await create(await bob(), 1, '23:00', '23:45');
    const inside = await app.inject({
      method: 'GET',
      url: window('2030-01-16T23:30:00Z', '2030-01-17T00:00:00Z'),
      cookies: await bob(),
    });
    expect(inside.json()).toHaveLength(1);
    const touching = await app.inject({
      method: 'GET',
      url: window('2030-01-16T23:45:00Z', '2030-01-17T00:00:00Z'),
      cookies: await bob(),
    });
    expect(touching.json()).toHaveLength(0);
  });

  it('exclut une réservation qui commence exactement à la fin de la fenêtre', async () => {
    await create(await bob(), 1, '09:00', '10:00');
    const response = await app.inject({
      method: 'GET',
      url: window('2030-01-16T08:00:00Z', '2030-01-16T09:00:00Z'),
      cookies: await bob(),
    });
    expect(response.json()).toEqual([]);
  });

  it('refuse une fenêtre invalide ou trop large (400), une salle inconnue (404), sans session (401)', async () => {
    const cookies = await bob();
    expect(
      (
        await app.inject({
          method: 'GET',
          url: window('2030-01-17T00:00:00Z', '2030-01-16T00:00:00Z'),
          cookies,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: window('2030-01-01T00:00:00Z', '2030-03-01T00:00:00Z'),
          cookies,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await app.inject({ method: 'GET', url: '/api/rooms/1/bookings?from=x&to=y', cookies }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/rooms/999/bookings?from=2030-01-16T00:00:00Z&to=2030-01-17T00:00:00Z',
          cookies,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: window('2030-01-16T00:00:00Z', '2030-01-17T00:00:00Z'),
        })
      ).statusCode,
    ).toBe(401);
  });
});

describe('GET /api/bookings/mine', () => {
  it('ne renvoie que mes réservations non terminées, de la plus proche à la plus lointaine', async () => {
    await create(await bob(), 1, '14:00', '15:00', '18');
    await create(await bob(), 2, '09:00', '10:00', '17');
    await create(await chloe(), 1, '09:00', '10:00', '16');
    const response = await app.inject({
      method: 'GET',
      url: '/api/bookings/mine',
      cookies: await bob(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().map((b: { startsAt: string }) => b.startsAt)).toEqual([
      '2030-01-17T09:00:00.000Z',
      '2030-01-18T14:00:00.000Z',
    ]);
  });

  it('inclut une réservation en cours et exclut celle qui se termine exactement maintenant', async () => {
    await create(await bob(), 1, '09:00', '10:00');
    const during = buildTestApp(db, new Date('2030-01-16T09:30:00Z'));
    const atEnd = buildTestApp(db, new Date('2030-01-16T10:00:00Z'));
    try {
      const inProgress = await during.inject({
        method: 'GET',
        url: '/api/bookings/mine',
        cookies: await loginCookie(during, 'bob@example.test'),
      });
      expect(inProgress.json()).toHaveLength(1);
      const ended = await atEnd.inject({
        method: 'GET',
        url: '/api/bookings/mine',
        cookies: await loginCookie(atEnd, 'bob@example.test'),
      });
      expect(ended.json()).toHaveLength(0);
    } finally {
      await during.close();
      await atEnd.close();
    }
  });

  it('exclut les réservations terminées', async () => {
    await create(await bob(), 1, '09:00', '10:00');
    const later = buildTestApp(db, new Date('2030-01-16T10:00:00Z'));
    try {
      const response = await later.inject({
        method: 'GET',
        url: '/api/bookings/mine',
        cookies: await loginCookie(later, 'bob@example.test'),
      });
      expect(response.json()).toEqual([]);
    } finally {
      await later.close();
    }
  });
});

describe('PUT /api/bookings/:id', () => {
  it('modifie sa réservation (200)', async () => {
    const booking = (await create(await bob(), 1, '09:00', '10:00')).json();
    const response = await app.inject({
      method: 'PUT',
      url: `/api/bookings/${booking.id}`,
      cookies: await bob(),
      payload: { ...slot('16', '11:00', '12:00'), title: 'Déplacée' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id: booking.id,
      title: 'Déplacée',
      startsAt: '2030-01-16T11:00:00.000Z',
    });
  });

  it("refuse la réservation d'un autre (403) — y compris pour l'admin —, un conflit (409) et une réservation inconnue (404)", async () => {
    const mine = (await create(await bob(), 1, '09:00', '10:00')).json();
    await create(await chloe(), 1, '11:00', '12:00');
    const payload = { ...slot('16', '09:00', '10:00'), title: 'x' };
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: `/api/bookings/${mine.id}`,
          cookies: await chloe(),
          payload,
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: `/api/bookings/${mine.id}`,
          cookies: await admin(),
          payload,
        })
      ).statusCode,
    ).toBe(403);
    const conflict = await app.inject({
      method: 'PUT',
      url: `/api/bookings/${mine.id}`,
      cookies: await bob(),
      payload: { ...slot('16', '09:00', '11:30'), title: 'x' },
    });
    expect(conflict.statusCode).toBe(409);
    expect(
      (await app.inject({ method: 'PUT', url: '/api/bookings/999', cookies: await bob(), payload }))
        .statusCode,
    ).toBe(404);
  });
});

describe('DELETE /api/bookings/:id', () => {
  it('annule sa réservation (204) et libère le créneau', async () => {
    const booking = (await create(await bob(), 1, '09:00', '10:00')).json();
    const response = await app.inject({
      method: 'DELETE',
      url: `/api/bookings/${booking.id}`,
      cookies: await bob(),
    });
    expect(response.statusCode).toBe(204);
    expect((await create(await chloe(), 1, '09:00', '10:00')).statusCode).toBe(201);
  });

  it("refuse la réservation d'un autre (403), y compris pour l'admin, et une réservation inconnue (404)", async () => {
    const booking = (await create(await bob(), 1, '09:00', '10:00')).json();
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/bookings/${booking.id}`,
          cookies: await chloe(),
        })
      ).statusCode,
    ).toBe(403);
    const asAdmin = await app.inject({
      method: 'DELETE',
      url: `/api/bookings/${booking.id}`,
      cookies: await admin(),
    });
    expect(asAdmin.statusCode).toBe(403);
    expect(asAdmin.json().error.code).toBe('FORBIDDEN');
    expect(
      (await app.inject({ method: 'DELETE', url: '/api/bookings/999', cookies: await bob() }))
        .statusCode,
    ).toBe(404);
  });

  it('refuse une réservation déjà commencée (409 BOOKING_STARTED)', async () => {
    const booking = (await create(await bob(), 1, '09:00', '10:00')).json();
    const later = buildTestApp(db, new Date('2030-01-16T09:30:00Z'));
    try {
      const response = await later.inject({
        method: 'DELETE',
        url: `/api/bookings/${booking.id}`,
        cookies: await loginCookie(later, 'bob@example.test'),
      });
      expect(response.statusCode).toBe(409);
      expect(response.json().error.code).toBe('BOOKING_STARTED');
    } finally {
      await later.close();
    }
  });

  it("refuse l'annulation à l'instant exact du début (409 BOOKING_STARTED)", async () => {
    const booking = (await create(await bob(), 1, '09:00', '10:00')).json();
    const atStart = buildTestApp(db, new Date('2030-01-16T09:00:00Z'));
    try {
      const response = await atStart.inject({
        method: 'DELETE',
        url: `/api/bookings/${booking.id}`,
        cookies: await loginCookie(atStart, 'bob@example.test'),
      });
      expect(response.statusCode).toBe(409);
      // Une minute avant le début, l'annulation reste possible.
      const before = buildTestApp(db, new Date('2030-01-16T08:59:00Z'));
      try {
        const ok = await before.inject({
          method: 'DELETE',
          url: `/api/bookings/${booking.id}`,
          cookies: await loginCookie(before, 'bob@example.test'),
        });
        expect(ok.statusCode).toBe(204);
      } finally {
        await before.close();
      }
    } finally {
      await atStart.close();
    }
  });

  it('exige une session (401)', async () => {
    expect((await app.inject({ method: 'DELETE', url: '/api/bookings/1' })).statusCode).toBe(401);
  });
});
