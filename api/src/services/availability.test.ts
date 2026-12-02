import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb } from '../../test/db.ts';
import { seed } from '../db/seed.ts';
import { AppError } from '../errors.ts';
import { isRoomAvailable, listAvailableRooms } from './availability.ts';
import { createBooking } from './bookings.ts';

const client = await openTestDb();
const { db } = client;
afterAll(() => client.pool.end());

// Utilisateurs du seed : 2 = Bob. Salles : 1 = Atlas, 2 = Borealis.
const BOB = 2;
const now = new Date('2030-01-15T08:00:00Z');
const at = (hhmm: string) => new Date(`2030-01-15T${hhmm}:00Z`);

beforeEach(async () => {
  await seed(db);
  await createBooking(
    db,
    BOB,
    { roomId: 1, startsAt: at('10:00'), endsAt: at('11:00'), title: 'Point' },
    now,
  );
});

describe('isRoomAvailable', () => {
  it('est faux quand le créneau chevauche une réservation', async () => {
    expect(await isRoomAvailable(db, 1, at('10:30'), at('11:30'))).toBe(false);
    expect(await isRoomAvailable(db, 1, at('09:00'), at('10:15'))).toBe(false);
    expect(await isRoomAvailable(db, 1, at('10:00'), at('11:00'))).toBe(false);
  });

  it('est vrai quand les créneaux se touchent seulement (intervalles [début, fin))', async () => {
    expect(await isRoomAvailable(db, 1, at('11:00'), at('12:00'))).toBe(true);
    expect(await isRoomAvailable(db, 1, at('09:00'), at('10:00'))).toBe(true);
  });

  it('est vrai pour une autre salle', async () => {
    expect(await isRoomAvailable(db, 2, at('10:00'), at('11:00'))).toBe(true);
  });

  it('lève NOT_FOUND pour une salle inconnue', async () => {
    await expect(isRoomAvailable(db, 999, at('10:00'), at('11:00'))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('lève VALIDATION_ERROR si la fin n’est pas après le début', async () => {
    const error = await isRoomAvailable(db, 1, at('11:00'), at('10:00')).catch((e) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe('VALIDATION_ERROR');
  });
});

describe('listAvailableRooms', () => {
  it('exclut les salles occupées sur le créneau', async () => {
    const rooms = await listAvailableRooms(db, at('10:00'), at('11:00'));
    expect(rooms.map((r) => r.id)).not.toContain(1);
    expect(rooms.map((r) => r.id)).toContain(2);
  });

  it('renvoie toutes les salles quand le créneau est libre', async () => {
    const rooms = await listAvailableRooms(db, at('14:00'), at('15:00'));
    expect(rooms.map((r) => r.id)).toEqual(expect.arrayContaining([1, 2]));
  });

  it('filtre par capacité minimale', async () => {
    const all = await listAvailableRooms(db, at('14:00'), at('15:00'));
    const biggest = Math.max(...all.map((r) => r.capacity));
    const filtered = await listAvailableRooms(db, at('14:00'), at('15:00'), biggest);
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((r) => r.capacity >= biggest)).toBe(true);
    expect(await listAvailableRooms(db, at('14:00'), at('15:00'), biggest + 1)).toEqual([]);
  });
});
