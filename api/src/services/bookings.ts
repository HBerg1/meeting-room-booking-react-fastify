import { and, asc, eq, gt, gte, lt, lte, ne } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { PG_EXCLUSION_VIOLATION, pgErrorCode } from '../db/errors.ts';
import { bookings, rooms, users, type Booking } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { validateSlot, type SlotInput } from './bookingValidation.ts';
import { findConflict, type RoomBooking } from './overlap.ts';

export interface NewBookingInput extends SlotInput {
  roomId: number;
}

function conflictError(conflict: RoomBooking | undefined): AppError {
  const details = conflict
    ? {
        conflict: {
          id: conflict.id,
          roomId: conflict.roomId,
          startsAt: conflict.startsAt.toISOString(),
          endsAt: conflict.endsAt.toISOString(),
        },
      }
    : undefined;
  return new AppError('BOOKING_CONFLICT', 'Ce créneau est déjà réservé pour cette salle.', details);
}

/**
 * Cherche la réservation en conflit. La requête SQL ramène un sur-ensemble (bornes fermées, donc
 * les réservations qui se touchent aussi) ; la décision exacte revient à `findConflict`, seule source
 * de vérité de la règle côté application.
 */
async function findExistingConflict(
  db: Db,
  candidate: RoomBooking,
): Promise<RoomBooking | undefined> {
  const nearby = await db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.roomId, candidate.roomId),
        gte(bookings.endsAt, candidate.startsAt),
        lte(bookings.startsAt, candidate.endsAt),
        candidate.id === undefined ? undefined : ne(bookings.id, candidate.id),
      ),
    );
  return findConflict(candidate, nearby);
}

/**
 * Crée une réservation pour `userId`. Le conflit est détecté d'abord par `findConflict` (message clair),
 * puis, en cas de course entre deux demandes, par la contrainte d'exclusion PostgreSQL (23P01).
 */
export async function createBooking(
  db: Db,
  userId: number,
  input: NewBookingInput,
  now: Date = new Date(),
): Promise<Booking> {
  const slot = validateSlot(input, now);

  const [room] = await db.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, input.roomId));
  if (!room) throw new AppError('NOT_FOUND', 'Salle introuvable.');

  const candidate: RoomBooking = { roomId: input.roomId, ...slot };
  const conflict = await findExistingConflict(db, candidate);
  if (conflict) throw conflictError(conflict);

  try {
    const [created] = await db
      .insert(bookings)
      .values({ roomId: input.roomId, userId, ...slot })
      .returning();
    return created!;
  } catch (error) {
    if (pgErrorCode(error) === PG_EXCLUSION_VIOLATION) {
      throw conflictError(await findExistingConflict(db, candidate));
    }
    throw error;
  }
}

/** Modifie le créneau et le titre d'une réservation (la salle ne change pas). Réservée à son auteur. */
export async function updateBooking(
  db: Db,
  userId: number,
  bookingId: number,
  input: SlotInput,
  now: Date = new Date(),
): Promise<Booking> {
  const [existing] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!existing) throw new AppError('NOT_FOUND', 'Réservation introuvable.');
  if (existing.userId !== userId) {
    throw new AppError('FORBIDDEN', 'Vous ne pouvez modifier que vos propres réservations.');
  }

  const slot = validateSlot(input, now);
  const candidate: RoomBooking = { id: existing.id, roomId: existing.roomId, ...slot };
  const conflict = await findExistingConflict(db, candidate);
  if (conflict) throw conflictError(conflict);

  try {
    const [updated] = await db
      .update(bookings)
      .set(slot)
      .where(eq(bookings.id, bookingId))
      .returning();
    return updated!;
  } catch (error) {
    if (pgErrorCode(error) === PG_EXCLUSION_VIOLATION) {
      throw conflictError(await findExistingConflict(db, candidate));
    }
    throw error;
  }
}

/** Réservation telle qu'exposée par l'API (voir docs/openapi.yaml). */
export interface BookingDto {
  id: number;
  roomId: number;
  userId: number;
  userName: string;
  startsAt: string;
  endsAt: string;
  title: string;
}

export function toBookingDto(booking: Booking, userName: string): BookingDto {
  return {
    id: booking.id,
    roomId: booking.roomId,
    userId: booking.userId,
    userName,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    title: booking.title,
  };
}

const bookingColumns = {
  id: bookings.id,
  roomId: bookings.roomId,
  userId: bookings.userId,
  userName: users.name,
  startsAt: bookings.startsAt,
  endsAt: bookings.endsAt,
  title: bookings.title,
};

function withIsoDates(
  rows: Array<Omit<BookingDto, 'startsAt' | 'endsAt'> & { startsAt: Date; endsAt: Date }>,
) {
  return rows.map((row) => ({
    ...row,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
  }));
}

/** Réservations d'une salle qui rencontrent la fenêtre [from, to) (calendrier). */
export async function listRoomBookings(
  db: Db,
  roomId: number,
  from: Date,
  to: Date,
): Promise<BookingDto[]> {
  const [room] = await db.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, roomId));
  if (!room) throw new AppError('NOT_FOUND', 'Salle introuvable.');
  const rows = await db
    .select(bookingColumns)
    .from(bookings)
    .innerJoin(users, eq(bookings.userId, users.id))
    .where(and(eq(bookings.roomId, roomId), lt(bookings.startsAt, to), gt(bookings.endsAt, from)))
    .orderBy(asc(bookings.startsAt));
  return withIsoDates(rows);
}

/** Réservations de l'utilisateur qui ne sont pas terminées (en cours ou à venir). */
export async function listMyBookings(
  db: Db,
  userId: number,
  now: Date = new Date(),
): Promise<BookingDto[]> {
  const rows = await db
    .select(bookingColumns)
    .from(bookings)
    .innerJoin(users, eq(bookings.userId, users.id))
    .where(and(eq(bookings.userId, userId), gt(bookings.endsAt, now)))
    .orderBy(asc(bookings.startsAt));
  return withIsoDates(rows);
}

/** Annule (supprime) sa réservation. Refusé si elle a déjà commencé (BOOKING_STARTED). */
export async function cancelBooking(
  db: Db,
  userId: number,
  bookingId: number,
  now: Date = new Date(),
): Promise<void> {
  const [existing] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!existing) throw new AppError('NOT_FOUND', 'Réservation introuvable.');
  if (existing.userId !== userId) {
    throw new AppError('FORBIDDEN', 'Vous ne pouvez annuler que vos propres réservations.');
  }
  if (existing.startsAt.getTime() <= now.getTime()) {
    throw new AppError(
      'BOOKING_STARTED',
      'Cette réservation a déjà commencé : elle ne peut plus être annulée.',
    );
  }
  await db.delete(bookings).where(eq(bookings.id, bookingId));
}
