import { describe, expect, it } from 'vitest';
import {
  formatRange,
  freeSlots,
  isoToLocalInput,
  localDayWindow,
  localInputToIso,
  toDateInputValue,
} from './dates.ts';

// Les tests s'exécutent en Europe/Paris (voir vite.config.ts).
const at = (hhmm: string) => new Date(`2030-01-16T${hhmm}:00+01:00`);
const range = (from: string, to: string) => ({ start: at(from), end: at(to) });

describe('conversions local <-> UTC', () => {
  it('convertit une saisie locale en instant UTC et inversement', () => {
    expect(localInputToIso('2030-01-16T09:00')).toBe('2030-01-16T08:00:00.000Z');
    expect(isoToLocalInput('2030-01-16T08:00:00.000Z')).toBe('2030-01-16T09:00');
  });

  it("gère l'heure d'été (UTC+2)", () => {
    expect(localInputToIso('2030-07-16T09:00')).toBe('2030-07-16T07:00:00.000Z');
  });

  it('formate un jour local et une plage horaire', () => {
    expect(toDateInputValue(new Date(2030, 0, 5))).toBe('2030-01-05');
    expect(formatRange('2030-01-16T08:00:00.000Z', '2030-01-16T09:30:00.000Z')).toBe(
      '09:00 – 10:30',
    );
  });

  it("calcule la fenêtre d'un jour local, y compris un jour de changement d'heure (23 h)", () => {
    const normal = localDayWindow('2030-01-16');
    expect(normal.end.getTime() - normal.start.getTime()).toBe(24 * 3600_000);
    expect(normal.start.toISOString()).toBe('2030-01-15T23:00:00.000Z');
    const spring = localDayWindow('2030-03-31'); // passage à l'heure d'été en France
    expect(spring.end.getTime() - spring.start.getTime()).toBe(23 * 3600_000);
  });
});

describe('freeSlots', () => {
  const day = range('08:00', '20:00');

  it("renvoie toute la fenêtre quand il n'y a aucune réservation", () => {
    expect(freeSlots([], day)).toEqual([day]);
  });

  it('renvoie les trous entre les réservations', () => {
    const result = freeSlots([range('09:00', '10:00'), range('13:00', '14:00')], day);
    expect(result).toEqual([
      range('08:00', '09:00'),
      range('10:00', '13:00'),
      range('14:00', '20:00'),
    ]);
  });

  it('ne crée pas de créneau libre entre des réservations qui se touchent', () => {
    const result = freeSlots([range('09:00', '10:00'), range('10:00', '11:00')], day);
    expect(result).toEqual([range('08:00', '09:00'), range('11:00', '20:00')]);
  });

  it('tronque les réservations qui dépassent la fenêtre et ignore celles en dehors', () => {
    const result = freeSlots(
      [range('06:00', '09:00'), range('19:00', '22:00'), range('21:00', '22:00')],
      day,
    );
    expect(result).toEqual([range('09:00', '19:00')]);
  });

  it('gère des réservations incluses les unes dans les autres', () => {
    const result = freeSlots([range('09:00', '12:00'), range('10:00', '11:00')], day);
    expect(result).toEqual([range('08:00', '09:00'), range('12:00', '20:00')]);
  });

  it('renvoie une liste vide quand la fenêtre est entièrement occupée', () => {
    expect(freeSlots([range('07:00', '21:00')], day)).toEqual([]);
  });
});
