/** Intervalle semi-ouvert [startsAt, endsAt) : l'instant de fin n'est pas inclus. */
export interface Interval {
  startsAt: Date;
  endsAt: Date;
}

export interface RoomBooking extends Interval {
  id?: number;
  roomId: number;
}

/**
 * Deux intervalles semi-ouverts se chevauchent si chacun commence avant la fin de l'autre.
 * Deux intervalles qui se touchent (fin de l'un = début de l'autre) ne se chevauchent pas.
 * Les dates sont comparées par instant (`getTime`), pas par référence.
 */
export function intervalsOverlap(a: Interval, b: Interval): boolean {
  return a.startsAt.getTime() < b.endsAt.getTime() && b.startsAt.getTime() < a.endsAt.getTime();
}

/**
 * Renvoie la première réservation de `existing` qui entre en conflit avec `candidate`, sinon `undefined`.
 * Seules les réservations de la même salle comptent. Si `candidate` a un `id` (modification),
 * la réservation portant cet `id` est exclue du test.
 */
export function findConflict(
  candidate: RoomBooking,
  existing: readonly RoomBooking[],
): RoomBooking | undefined {
  return existing.find(
    (booking) =>
      booking.roomId === candidate.roomId &&
      (candidate.id === undefined || booking.id !== candidate.id) &&
      intervalsOverlap(candidate, booking),
  );
}
