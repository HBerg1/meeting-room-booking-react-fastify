import { ApiError } from '../api/client.ts';
import { formatRange } from '../lib/dates.ts';

interface ConflictDetails {
  conflict?: { startsAt?: string; endsAt?: string };
}

/** Message affiché à l'utilisateur ; pour un conflit, il précise le créneau déjà réservé (en heure locale). */
export function describeError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Une erreur inattendue est survenue.';
  if (error.code === 'BOOKING_CONFLICT') {
    const conflict = (error.details as ConflictDetails | undefined)?.conflict;
    if (conflict?.startsAt && conflict.endsAt) {
      return `${error.message} Créneau déjà occupé : ${formatRange(conflict.startsAt, conflict.endsAt)}.`;
    }
  }
  return error.message;
}
