import { and, eq, gt, lt } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { bookings, rooms, type Room } from '../db/schema.ts';
import { AppError } from '../errors.ts';

function assertWindow(from: Date, to: Date): void {
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new AppError('VALIDATION_ERROR', 'Les dates de début et de fin doivent être valides.');
  }
  if (to.getTime() <= from.getTime()) {
    throw new AppError('VALIDATION_ERROR', 'La fin doit être après le début.');
  }
}

/** Vrai si aucune réservation de la salle ne chevauche [from, to) (les créneaux contigus sont libres). */
export async function isRoomAvailable(
  db: Db,
  roomId: number,
  from: Date,
  to: Date,
): Promise<boolean> {
  assertWindow(from, to);
  const [room] = await db.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, roomId));
  if (!room) throw new AppError('NOT_FOUND', 'Salle introuvable.');
  const [conflict] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.roomId, roomId), lt(bookings.startsAt, to), gt(bookings.endsAt, from)))
    .limit(1);
  return conflict === undefined;
}

/** Salles libres sur [from, to), triées par nom, avec capacité minimale optionnelle. */
export async function listAvailableRooms(
  db: Db,
  from: Date,
  to: Date,
  minCapacity = 1,
): Promise<Room[]> {
  assertWindow(from, to);
  const all = await db.select().from(rooms).orderBy(rooms.name);
  const busy = await db
    .selectDistinct({ roomId: bookings.roomId })
    .from(bookings)
    .where(and(lt(bookings.startsAt, to), gt(bookings.endsAt, from)));
  const busyIds = new Set(busy.map((b) => b.roomId));
  return all.filter((room) => room.capacity >= minCapacity && !busyIds.has(room.id));
}
