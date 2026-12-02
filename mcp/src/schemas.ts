import { z } from 'zod';

/** Instant ISO 8601 en UTC, suffixe `Z` obligatoire (comme l'API HTTP). */
const isoInstant = z.iso
  .datetime()
  .describe('Instant ISO 8601 en UTC avec le suffixe Z, ex. 2030-01-16T09:00:00Z');

export const listRoomsInput = z.object({}).strict();

export const checkAvailabilityInput = z
  .object({
    startsAt: isoInstant,
    endsAt: isoInstant,
    minCapacity: z.number().int().min(1).max(500).optional().describe('Capacité minimale'),
  })
  .strict();

export const createBookingInput = z
  .object({
    roomId: z.number().int().positive(),
    startsAt: isoInstant.describe('Début, sur une grille de 15 min UTC'),
    endsAt: isoInstant.describe('Fin, sur une grille de 15 min UTC, 8 h maximum après le début'),
    title: z.string().trim().min(1).max(100),
  })
  .strict();

export const listMyBookingsInput = z.object({}).strict();

export const updateBookingInput = z
  .object({
    bookingId: z.number().int().positive(),
    startsAt: isoInstant.describe('Nouveau début, sur une grille de 15 min UTC'),
    endsAt: isoInstant.describe('Nouvelle fin, sur une grille de 15 min UTC, 8 h maximum'),
    title: z.string().trim().min(1).max(100),
  })
  .strict();

export const cancelBookingInput = z.object({ bookingId: z.number().int().positive() }).strict();

export type CheckAvailabilityInput = z.infer<typeof checkAvailabilityInput>;
export type CreateBookingInput = z.infer<typeof createBookingInput>;

/**
 * Outils qui écrivent en base, avec le schéma de leurs arguments. L'agent ne les exécute jamais
 * sans confirmation humaine explicite : cette table est la liste blanche de ces outils.
 */
export const WRITE_TOOL_SCHEMAS = {
  create_booking: createBookingInput,
  update_booking: updateBookingInput,
  cancel_booking: cancelBookingInput,
} as const;
export const WRITE_TOOLS: readonly string[] = Object.keys(WRITE_TOOL_SCHEMAS);
