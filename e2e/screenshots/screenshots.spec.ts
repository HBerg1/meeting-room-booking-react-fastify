import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { ACCOUNTS, apiSession, bookViaApi, futureDay, loginPage } from '../tests/helpers.ts';

const out = (name: string) =>
  fileURLToPath(new URL(`../../docs/screenshots/${name}`, import.meta.url));

test('captures du README : liste des salles et calendrier', async ({
  page,
  playwright,
  baseURL,
}) => {
  const day = futureDay(3);

  // Quelques réservations de comptes de test pour un calendrier réaliste (salle 1 = « Salle Atlas » du seed).
  const bookings = [
    { as: ACCOUNTS.chloe.email, from: '09:00', to: '10:30', title: 'Point équipe produit' },
    { as: ACCOUNTS.admin.email, from: '11:00', to: '12:00', title: 'Entretien candidat' },
    { as: ACCOUNTS.bob.email, from: '14:00', to: '15:00', title: 'Revue de sprint' },
  ];
  for (const booking of bookings) {
    const session = await apiSession(playwright, baseURL!, booking.as);
    await bookViaApi(session, { roomId: 1, day, ...booking });
    await session.dispose();
  }

  await loginPage(page, ACCOUNTS.bob.email);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Salles', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Salle Atlas' })).toBeVisible();
  await page.screenshot({ path: out('salles.png') });

  await page.goto(`/rooms/1?jour=${day}`);
  const list = page.getByRole('list', { name: 'Réservations du jour' });
  await expect(list).toContainText('Revue de sprint');
  await expect(page.getByRole('list', { name: 'Créneaux libres' })).toBeVisible();
  await page.screenshot({ path: out('calendrier.png'), fullPage: true });
});
