import { describe, expect, it } from 'vitest';
import { AppError } from '../errors.ts';
import { validateSlot } from './bookingValidation.ts';

const now = new Date('2030-01-15T08:00:00Z');
const slot = (from: string, to: string, title = 'Réunion') => ({
  startsAt: new Date(`2030-01-15T${from}Z`),
  endsAt: new Date(`2030-01-15T${to}Z`),
  title,
});

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof AppError ? error.code : `autre:${String(error)}`;
  }
  return undefined;
}

describe('validateSlot', () => {
  it('accepte un créneau valide et nettoie le titre', () => {
    const result = validateSlot(slot('09:00', '10:00', '  Point équipe  '), now);
    expect(result.title).toBe('Point équipe');
    expect(result.startsAt.toISOString()).toBe('2030-01-15T09:00:00.000Z');
  });

  it('accepte un début égal à maintenant', () => {
    expect(codeOf(() => validateSlot(slot('08:00', '09:00'), now))).toBeUndefined();
  });

  it('refuse un début dans le passé (BOOKING_IN_PAST)', () => {
    expect(codeOf(() => validateSlot(slot('07:45', '09:00'), now))).toBe('BOOKING_IN_PAST');
  });

  it.each([
    ['fin égale au début', '09:00', '09:00'],
    ['fin avant le début', '10:00', '09:00'],
  ])('refuse : %s (VALIDATION_ERROR)', (_n, from, to) => {
    expect(codeOf(() => validateSlot(slot(from, to), now))).toBe('VALIDATION_ERROR');
  });

  it('accepte exactement 8 h et refuse 8 h 15', () => {
    expect(codeOf(() => validateSlot(slot('09:00', '17:00'), now))).toBeUndefined();
    expect(codeOf(() => validateSlot(slot('09:00', '17:15'), now))).toBe('VALIDATION_ERROR');
  });

  it.each([
    ['début à 09:07', '09:07', '10:00'],
    ['fin à 10:10', '09:00', '10:10'],
    ['début à 09:00:30', '09:00:30', '10:00'],
  ])('refuse hors grille de 15 minutes : %s', (_n, from, to) => {
    expect(codeOf(() => validateSlot(slot(from, to), now))).toBe('VALIDATION_ERROR');
  });

  it("accepte les quarts d'heure", () => {
    expect(codeOf(() => validateSlot(slot('09:15', '09:45'), now))).toBeUndefined();
  });

  it.each([
    ['titre vide', ''],
    ['titre de espaces', '   '],
    ['titre de 101 caractères', 'x'.repeat(101)],
  ])('refuse : %s', (_n, title) => {
    expect(codeOf(() => validateSlot(slot('09:00', '10:00', title), now))).toBe('VALIDATION_ERROR');
  });

  it('accepte un titre de 100 caractères', () => {
    expect(
      codeOf(() => validateSlot(slot('09:00', '10:00', 'x'.repeat(100)), now)),
    ).toBeUndefined();
  });

  it('refuse une date invalide', () => {
    const bad = {
      startsAt: new Date('pas une date'),
      endsAt: new Date('2030-01-15T10:00:00Z'),
      title: 'x',
    };
    expect(codeOf(() => validateSlot(bad, now))).toBe('VALIDATION_ERROR');
  });
});
