import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb } from '../../test/db.ts';
import { seed } from '../db/seed.ts';
import { AppError } from '../errors.ts';
import { createBooking, updateBooking } from './bookings.ts';

const client = await openTestDb();
const { db } = client;
afterAll(() => client.pool.end());

// Utilisateurs du seed : 1 = admin, 2 = Bob, 3 = Chloé. Salles : 1 = Atlas, 2 = Borealis.
const BOB = 2;
const CHLOE = 3;
const now = new Date('2030-01-15T08:00:00Z');
const at = (hhmm: string) => new Date(`2030-01-15T${hhmm}:00Z`);
const input = (roomId: number, from: string, to: string, title = 'Réunion') => ({
  roomId,
  startsAt: at(from),
  endsAt: at(to),
  title,
});

async function appError(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("Une AppError était attendue, mais l'appel a réussi");
}

async function waitFor(condition: () => Promise<boolean>, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error('Condition non remplie dans le délai imparti');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/**
 * Simule une course de façon déterministe : une autre transaction insère un créneau sans l'avoir validé,
 * donc invisible du pré-contrôle. `action` démarre alors sa propre insertion, qui se bloque sur la
 * contrainte d'exclusion ; on valide ensuite l'autre transaction, ce qui provoque l'erreur 23P01.
 */
async function raceAgainstUncommitted<T>(from: string, to: string, action: () => Promise<T>) {
  const holder = await client.pool.connect();
  try {
    await holder.query('BEGIN');
    await holder.query(
      `INSERT INTO bookings (room_id, user_id, title, starts_at, ends_at) VALUES (1, $1, 'Concurrente', $2, $3)`,
      [CHLOE, at(from), at(to)],
    );
    const outcome = appError(action());
    await waitFor(async () => {
      const blocked = await holder.query(
        `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      return (blocked.rowCount ?? 0) > 0;
    });
    await holder.query('COMMIT');
    return await outcome;
  } finally {
    holder.release();
  }
}

beforeEach(() => seed(db));

describe('createBooking', () => {
  it('crée une réservation valide', async () => {
    const booking = await createBooking(db, BOB, input(1, '09:00', '10:00', '  Point  '), now);
    expect(booking).toMatchObject({ roomId: 1, userId: BOB, title: 'Point' });
    expect(booking.startsAt).toEqual(at('09:00'));
    expect(booking.endsAt).toEqual(at('10:00'));
  });

  it('refuse une salle inconnue (NOT_FOUND)', async () => {
    const error = await appError(createBooking(db, BOB, input(999, '09:00', '10:00'), now));
    expect(error.code).toBe('NOT_FOUND');
  });

  it('applique les validations de créneau (passé, grille, durée)', async () => {
    expect((await appError(createBooking(db, BOB, input(1, '07:00', '07:30'), now))).code).toBe(
      'BOOKING_IN_PAST',
    );
    expect((await appError(createBooking(db, BOB, input(1, '09:05', '10:00'), now))).code).toBe(
      'VALIDATION_ERROR',
    );
    expect((await appError(createBooking(db, BOB, input(1, '09:00', '18:00'), now))).code).toBe(
      'VALIDATION_ERROR',
    );
  });

  it('refuse un chevauchement avec un message clair et la réservation en conflit', async () => {
    const first = await createBooking(db, BOB, input(1, '09:00', '10:00'), now);
    const error = await appError(createBooking(db, CHLOE, input(1, '09:30', '10:30'), now));
    expect(error.code).toBe('BOOKING_CONFLICT');
    expect(error.status).toBe(409);
    expect(error.message).toContain('déjà réservé');
    expect(error.details).toEqual({
      conflict: {
        id: first.id,
        roomId: 1,
        startsAt: '2030-01-15T09:00:00.000Z',
        endsAt: '2030-01-15T10:00:00.000Z',
      },
    });
  });

  it('accepte des réservations qui se touchent et une autre salle', async () => {
    await createBooking(db, BOB, input(1, '09:00', '10:00'), now);
    await expect(createBooking(db, CHLOE, input(1, '10:00', '11:00'), now)).resolves.toBeDefined();
    await expect(createBooking(db, CHLOE, input(1, '08:00', '09:00'), now)).resolves.toBeDefined();
    await expect(createBooking(db, CHLOE, input(2, '09:00', '10:00'), now)).resolves.toBeDefined();
  });

  it("deux demandes simultanées pour le même créneau : une réussit, l'autre reçoit BOOKING_CONFLICT", async () => {
    const results = await Promise.allSettled([
      createBooking(db, BOB, input(1, '14:00', '15:00'), now),
      createBooking(db, CHLOE, input(1, '14:00', '15:00'), now),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const rejected = results.find((r) => r.status === 'rejected');
    expect(rejected?.reason).toBeInstanceOf(AppError);
    expect((rejected?.reason as AppError).code).toBe('BOOKING_CONFLICT');
  });

  it('convertit la violation de la contrainte PostgreSQL (23P01) en BOOKING_CONFLICT', async () => {
    const error = await raceAgainstUncommitted('16:00', '17:00', () =>
      createBooking(db, BOB, input(1, '16:00', '17:00'), now),
    );
    expect(error.code).toBe('BOOKING_CONFLICT');
    expect(error.details).toMatchObject({
      conflict: {
        roomId: 1,
        startsAt: '2030-01-15T16:00:00.000Z',
        endsAt: '2030-01-15T17:00:00.000Z',
      },
    });
  });
});

describe('updateBooking', () => {
  it('modifie sa propre réservation', async () => {
    const booking = await createBooking(db, BOB, input(1, '09:00', '10:00'), now);
    const updated = await updateBooking(
      db,
      BOB,
      booking.id,
      { startsAt: at('13:00'), endsAt: at('14:00'), title: 'Déplacée' },
      now,
    );
    expect(updated).toMatchObject({ id: booking.id, roomId: 1, userId: BOB, title: 'Déplacée' });
    expect(updated.startsAt).toEqual(at('13:00'));
  });

  it("n'entre pas en conflit avec elle-même (prolonger sur son propre créneau)", async () => {
    const booking = await createBooking(db, BOB, input(1, '09:00', '10:00'), now);
    const updated = await updateBooking(
      db,
      BOB,
      booking.id,
      { startsAt: at('09:00'), endsAt: at('10:30'), title: 'Réunion' },
      now,
    );
    expect(updated.endsAt).toEqual(at('10:30'));
  });

  it('refuse un conflit avec une autre réservation', async () => {
    const mine = await createBooking(db, BOB, input(1, '09:00', '10:00'), now);
    await createBooking(db, CHLOE, input(1, '11:00', '12:00'), now);
    const error = await appError(
      updateBooking(
        db,
        BOB,
        mine.id,
        { startsAt: at('09:00'), endsAt: at('11:30'), title: 'x' },
        now,
      ),
    );
    expect(error.code).toBe('BOOKING_CONFLICT');
  });

  it("refuse de modifier la réservation d'un autre (FORBIDDEN)", async () => {
    const booking = await createBooking(db, BOB, input(1, '09:00', '10:00'), now);
    const error = await appError(
      updateBooking(
        db,
        CHLOE,
        booking.id,
        { startsAt: at('13:00'), endsAt: at('14:00'), title: 'x' },
        now,
      ),
    );
    expect(error.code).toBe('FORBIDDEN');
    expect(error.status).toBe(403);
  });

  it('refuse une réservation inconnue (NOT_FOUND) et un nouveau début passé', async () => {
    expect(
      (
        await appError(
          updateBooking(
            db,
            BOB,
            999,
            { startsAt: at('13:00'), endsAt: at('14:00'), title: 'x' },
            now,
          ),
        )
      ).code,
    ).toBe('NOT_FOUND');
    const booking = await createBooking(db, BOB, input(1, '09:00', '10:00'), now);
    const error = await appError(
      updateBooking(
        db,
        BOB,
        booking.id,
        { startsAt: at('07:00'), endsAt: at('07:30'), title: 'x' },
        now,
      ),
    );
    expect(error.code).toBe('BOOKING_IN_PAST');
  });

  it("convertit aussi la violation 23P01 lors d'une modification", async () => {
    const booking = await createBooking(db, BOB, input(1, '09:00', '10:00'), now);
    const error = await raceAgainstUncommitted('16:00', '17:00', () =>
      updateBooking(
        db,
        BOB,
        booking.id,
        { startsAt: at('16:00'), endsAt: at('17:00'), title: 'x' },
        now,
      ),
    );
    expect(error.code).toBe('BOOKING_CONFLICT');
  });
});
