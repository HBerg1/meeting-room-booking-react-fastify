import { randomUUID } from 'node:crypto';
import {
  expect,
  type APIRequestContext,
  type Page,
  type PlaywrightWorkerArgs,
} from '@playwright/test';

// Comptes créés par le seed de l'API (api/src/db/seed.ts). Données de test uniquement.
export const PASSWORD = 'mot-de-passe-de-test';
export const ACCOUNTS = {
  admin: { email: 'admin@example.test', name: 'Alice Admin' },
  bob: { email: 'bob@example.test', name: 'Bob Martin' },
  chloe: { email: 'chloe@example.test', name: 'Chloé Durand' },
} as const;

type Playwright = PlaywrightWorkerArgs['playwright'];

/** Ouvre une session API indépendante du navigateur (son propre cookie) pour un compte du seed. */
export async function apiSession(
  playwright: Playwright,
  baseURL: string,
  email: string,
): Promise<APIRequestContext> {
  const request = await playwright.request.newContext({ baseURL });
  const response = await request.post('/api/auth/login', { data: { email, password: PASSWORD } });
  expect(response.ok(), `connexion API de ${email}`).toBeTruthy();
  return request;
}

/** Crée une salle propre au test (nom unique) : les tests ne partagent aucune donnée et sont rejouables. */
export async function createRoom(playwright: Playwright, baseURL: string) {
  const admin = await apiSession(playwright, baseURL, ACCOUNTS.admin.email);
  try {
    const name = `Salle E2E ${randomUUID().slice(0, 8)}`;
    const response = await admin.post('/api/rooms', { data: { name, capacity: 6 } });
    expect(response.status()).toBe(201);
    const room = (await response.json()) as { id: number; name: string };
    return room;
  } finally {
    await admin.dispose();
  }
}

/** `AAAA-MM-JJ` d'un jour futur (heure de Paris, fuseau fixé par playwright.config.ts). */
export function futureDay(daysAhead: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Réserve un créneau (heures locales de Paris) directement par l'API. */
export async function bookViaApi(
  request: APIRequestContext,
  booking: { roomId: number; day: string; from: string; to: string; title: string },
) {
  const response = await request.post('/api/bookings', {
    data: {
      roomId: booking.roomId,
      startsAt: new Date(`${booking.day}T${booking.from}`).toISOString(),
      endsAt: new Date(`${booking.day}T${booking.to}`).toISOString(),
      title: booking.title,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
}

/** Ouvre la session du navigateur par l'API (plus rapide que l'écran de connexion, déjà testé à part). */
export async function loginPage(page: Page, email: string) {
  const response = await page.request.post('/api/auth/login', {
    data: { email, password: PASSWORD },
  });
  expect(response.ok(), `connexion de ${email}`).toBeTruthy();
}
