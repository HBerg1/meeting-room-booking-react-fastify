import { AppError } from '../errors.ts';
import type { Interval } from './overlap.ts';

export const SLOT_MINUTES = 15;
export const MAX_DURATION_HOURS = 8;
export const MAX_TITLE_LENGTH = 100;

const MINUTE_MS = 60_000;
const SLOT_MS = SLOT_MINUTES * MINUTE_MS;
const MAX_DURATION_MS = MAX_DURATION_HOURS * 60 * MINUTE_MS;

export interface SlotInput extends Interval {
  title: string;
}

/**
 * Valide les règles propres à un créneau (hors conflit avec d'autres réservations) :
 * dates valides, fin après début, durée ≤ 8 h, début et fin sur une grille de 15 min (UTC),
 * titre de 1 à 100 caractères, début non passé. Renvoie le créneau normalisé (titre sans espaces autour).
 */
export function validateSlot(input: SlotInput, now: Date): SlotInput {
  const start = input.startsAt.getTime();
  const end = input.endsAt.getTime();
  const title = input.title.trim();

  if (Number.isNaN(start) || Number.isNaN(end)) {
    throw new AppError('VALIDATION_ERROR', 'Les dates de début et de fin doivent être valides.');
  }
  if (title.length < 1 || title.length > MAX_TITLE_LENGTH) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Le titre doit contenir entre 1 et ${MAX_TITLE_LENGTH} caractères.`,
    );
  }
  if (end <= start) {
    throw new AppError('VALIDATION_ERROR', 'La fin doit être après le début.');
  }
  if (start % SLOT_MS !== 0 || end % SLOT_MS !== 0) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Le début et la fin doivent tomber sur un multiple de ${SLOT_MINUTES} minutes.`,
    );
  }
  if (end - start > MAX_DURATION_MS) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Une réservation dure ${MAX_DURATION_HOURS} h au maximum.`,
    );
  }
  if (start < now.getTime()) {
    throw new AppError('BOOKING_IN_PAST', 'Le début de la réservation est déjà passé.');
  }
  return { startsAt: input.startsAt, endsAt: input.endsAt, title };
}
