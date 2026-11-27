import { count, eq, gt, and, lte } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { pgErrorCode } from '../db/errors.ts';
import { bookings, rooms, type Room } from '../db/schema.ts';
import { AppError } from '../errors.ts';

export interface RoomInput {
  name: string;
  capacity: number;
}

const PG_UNIQUE_VIOLATION = '23505';

function nameTaken(): AppError {
  return new AppError('ROOM_NAME_TAKEN', 'Une salle porte déjà ce nom.');
}

export function listRooms(db: Db): Promise<Room[]> {
  return db.select().from(rooms).orderBy(rooms.name);
}

export async function createRoom(db: Db, input: RoomInput): Promise<Room> {
  try {
    const [room] = await db.insert(rooms).values(input).returning();
    return room!;
  } catch (error) {
    if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) throw nameTaken();
    throw error;
  }
}

export async function updateRoom(db: Db, roomId: number, input: RoomInput): Promise<Room> {
  try {
    const [room] = await db.update(rooms).set(input).where(eq(rooms.id, roomId)).returning();
    if (!room) throw new AppError('NOT_FOUND', 'Salle introuvable.');
    return room;
  } catch (error) {
    if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) throw nameTaken();
    throw error;
  }
}

/**
 * Supprime une salle. Refusé (ROOM_HAS_BOOKINGS) s'il existe une réservation en cours ou à venir.
 * Les réservations déjà terminées sont supprimées avec la salle (la clé étrangère l'exige).
 */
export async function deleteRoom(db: Db, roomId: number, now: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    const [room] = await tx.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, roomId));
    if (!room) throw new AppError('NOT_FOUND', 'Salle introuvable.');

    const [upcoming] = await tx
      .select({ total: count() })
      .from(bookings)
      .where(and(eq(bookings.roomId, roomId), gt(bookings.endsAt, now)));
    if (upcoming && upcoming.total > 0) {
      throw new AppError(
        'ROOM_HAS_BOOKINGS',
        'Cette salle a des réservations en cours ou à venir : annulez-les avant de la supprimer.',
        { bookings: upcoming.total },
      );
    }
    await tx.delete(bookings).where(and(eq(bookings.roomId, roomId), lte(bookings.endsAt, now)));
    await tx.delete(rooms).where(eq(rooms.id, roomId));
  });
}
