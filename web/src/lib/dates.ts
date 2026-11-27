/** Fonctions de date : l'API parle en UTC, l'écran en heure locale du navigateur. */

export interface TimeRange {
  start: Date;
  end: Date;
}

/** `YYYY-MM-DD` du jour local. */
export function toDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Fenêtre [minuit local, minuit local suivant) d'un jour `YYYY-MM-DD` (sûre aux changements d'heure). */
export function localDayWindow(day: string): TimeRange {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return { start: new Date(y, m - 1, d), end: new Date(y, m - 1, d + 1) };
}

/** Valeur d'un champ `datetime-local` (`YYYY-MM-DDTHH:mm`, heure locale) -> instant ISO UTC. */
export function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}

/** Instant ISO UTC -> valeur d'un champ `datetime-local` (heure locale). */
export function isoToLocalInput(iso: string): string {
  const date = new Date(iso);
  return `${toDateInputValue(date)}T${formatTime(date)}`;
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function formatRange(startIso: string, endIso: string): string {
  return `${formatTime(new Date(startIso))} – ${formatTime(new Date(endIso))}`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * Créneaux libres dans `window` entre des réservations (intervalles semi-ouverts, qui peuvent se toucher).
 * Les réservations doivent être triées par début ; celles qui dépassent la fenêtre sont tronquées.
 */
export function freeSlots(busy: ReadonlyArray<TimeRange>, window: TimeRange): TimeRange[] {
  const free: TimeRange[] = [];
  let cursor = window.start.getTime();
  const windowEnd = window.end.getTime();
  for (const slot of busy) {
    const start = Math.max(slot.start.getTime(), window.start.getTime());
    const end = Math.min(slot.end.getTime(), windowEnd);
    if (end <= start) continue;
    if (start > cursor) free.push({ start: new Date(cursor), end: new Date(start) });
    cursor = Math.max(cursor, end);
  }
  if (cursor < windowEnd) free.push({ start: new Date(cursor), end: new Date(windowEnd) });
  return free;
}
