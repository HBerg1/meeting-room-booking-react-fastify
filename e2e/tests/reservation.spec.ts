import { expect, test } from '@playwright/test';
import { ACCOUNTS, createRoom, futureDay, loginPage } from './helpers.ts';

test('réserver une salle et la retrouver dans « Mes réservations »', async ({
  page,
  playwright,
  baseURL,
}) => {
  const room = await createRoom(playwright, baseURL!);
  const day = futureDay(10);
  await loginPage(page, ACCOUNTS.bob.email);

  await page.goto(`/rooms/${room.id}?jour=${day}`);
  await expect(page.getByRole('heading', { name: room.name })).toBeVisible();
  await expect(page.getByText('Aucune réservation ce jour-là.')).toBeVisible();

  const form = page.getByRole('form', { name: 'Nouvelle réservation' });
  await form.getByLabel('Début').fill(`${day}T09:00`);
  await form.getByLabel('Fin').fill(`${day}T10:30`);
  await form.getByLabel('Titre').fill('Point équipe');
  await form.getByRole('button', { name: 'Réserver' }).click();

  const bookings = page.getByRole('list', { name: 'Réservations du jour' });
  await expect(bookings).toContainText('09:00 – 10:30');
  await expect(bookings).toContainText('Point équipe');
  await expect(bookings).toContainText('Bob Martin');
  await expect(page.getByRole('list', { name: 'Créneaux libres' })).toContainText('10:30 – 20:00');

  await page.getByRole('link', { name: 'Mes réservations' }).click();
  const mine = page.getByRole('list', { name: 'Mes réservations à venir' });
  await expect(mine).toContainText('Point équipe');
  await expect(mine).toContainText(room.name);
});
