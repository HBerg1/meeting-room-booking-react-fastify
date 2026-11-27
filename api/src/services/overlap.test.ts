import { describe, expect, it } from 'vitest';
import { findConflict, intervalsOverlap, type RoomBooking } from './overlap.ts';

const at = (iso: string) => new Date(iso);
const slot = (from: string, to: string) => ({
  startsAt: at(`2030-01-15T${from}:00Z`),
  endsAt: at(`2030-01-15T${to}:00Z`),
});

describe('intervalsOverlap (intervalles semi-ouverts [début, fin))', () => {
  const existing = slot('09:00', '10:00');

  it.each([
    ['chevauchement par le début', '08:30', '09:30'],
    ['chevauchement par la fin', '09:30', '10:30'],
    ['réservation incluse', '09:15', '09:45'],
    ['réservation englobante', '08:00', '11:00'],
    ['créneau identique', '09:00', '10:00'],
    ['même début, fin plus tôt', '09:00', '09:30'],
    ['même fin, début plus tard', '09:30', '10:00'],
    ['une minute de chevauchement à la fin', '09:59', '11:00'],
    ['une minute de chevauchement au début', '08:00', '09:01'],
  ])('détecte : %s', (_name, from, to) => {
    expect(intervalsOverlap(slot(from, to), existing)).toBe(true);
  });

  it.each([
    ['se touche juste après (fin = début)', '10:00', '11:00'],
    ['se touche juste avant (début = fin)', '08:00', '09:00'],
    ['séparée après', '10:30', '11:30'],
    ['séparée avant', '07:00', '08:00'],
  ])('ne détecte pas : %s', (_name, from, to) => {
    expect(intervalsOverlap(slot(from, to), existing)).toBe(false);
  });

  it('est symétrique', () => {
    const a = slot('09:00', '10:00');
    const b = slot('09:30', '10:30');
    expect(intervalsOverlap(a, b)).toBe(intervalsOverlap(b, a));
    const c = slot('10:00', '11:00');
    expect(intervalsOverlap(a, c)).toBe(intervalsOverlap(c, a));
  });

  it('compare des instants, quel que soit le décalage horaire de la notation', () => {
    // 10:00+02:00 = 08:00Z : se termine exactement quand 08:00Z commence.
    const paris = {
      startsAt: at('2030-01-15T09:00:00+02:00'),
      endsAt: at('2030-01-15T10:00:00+02:00'),
    };
    expect(intervalsOverlap(paris, slot('08:00', '09:00'))).toBe(false); // 07:00Z–08:00Z puis 08:00Z–09:00Z
    expect(intervalsOverlap(paris, slot('07:30', '08:30'))).toBe(true);
  });

  it('compare par valeur, pas par référence', () => {
    expect(intervalsOverlap(slot('09:00', '10:00'), slot('09:00', '10:00'))).toBe(true);
  });
});

describe('findConflict', () => {
  const booking = (id: number, roomId: number, from: string, to: string): RoomBooking => ({
    id,
    roomId,
    ...slot(from, to),
  });

  const existing = [
    booking(1, 1, '09:00', '10:00'),
    booking(2, 1, '11:00', '12:00'),
    booking(3, 2, '09:00', '10:00'),
  ];

  it("renvoie undefined quand il n'y a aucune réservation", () => {
    expect(findConflict({ roomId: 1, ...slot('09:00', '10:00') }, [])).toBeUndefined();
  });

  it('renvoie la réservation en conflit dans la même salle', () => {
    expect(findConflict({ roomId: 1, ...slot('09:30', '10:30') }, existing)).toBe(existing[0]);
  });

  it('ignore les réservations des autres salles', () => {
    expect(findConflict({ roomId: 3, ...slot('09:00', '10:00') }, existing)).toBeUndefined();
    expect(findConflict({ roomId: 2, ...slot('10:00', '11:00') }, existing)).toBeUndefined();
  });

  it('autorise une réservation qui touche les autres sans les chevaucher', () => {
    expect(findConflict({ roomId: 1, ...slot('10:00', '11:00') }, existing)).toBeUndefined();
  });

  it('renvoie la première réservation en conflit quand il y en a plusieurs', () => {
    expect(findConflict({ roomId: 1, ...slot('09:30', '11:30') }, existing)).toBe(existing[0]);
  });

  it('exclut la réservation modifiée du test (pas de conflit avec elle-même)', () => {
    const modified = { id: 1, roomId: 1, ...slot('09:15', '10:15') };
    expect(findConflict(modified, existing)).toBeUndefined();
  });

  it("détecte quand même un conflit avec une autre réservation lors d'une modification", () => {
    const modified = { id: 1, roomId: 1, ...slot('09:30', '11:30') };
    expect(findConflict(modified, existing)).toBe(existing[1]);
  });

  it('une nouvelle réservation (sans id) est comparée à toutes les réservations', () => {
    expect(findConflict({ roomId: 1, ...slot('09:00', '10:00') }, existing)).toBe(existing[0]);
  });
});
