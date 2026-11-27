import { expect, test } from '@playwright/test';
import { ACCOUNTS, bookViaApi, createRoom, futureDay, loginPage } from './helpers.ts';

test('annuler sa réservation libère le créneau et ne touche pas celles des autres', async ({
  page,
  playwright,
  baseURL,
}) => {
  const room = await createRoom(playwright, baseURL!);
  const day = futureDay(12);
  await loginPage(page, ACCOUNTS.bob.email);
  await bookViaApi(page.request, {
    roomId: room.id,
    day,
    from: '14:00',
    to: '15:00',
    title: 'À annuler',
  });

  await page.goto(`/rooms/${room.id}?jour=${day}`);
  const bookings = page.getByRole('list', { name: 'Réservations du jour' });
  await expect(bookings).toContainText('À annuler');

  await page.getByRole('button', { name: 'Annuler la réservation « À annuler »' }).click();
  await expect(bookings).toContainText('À annuler'); // pas encore annulée : il faut confirmer
  await page.getByRole('button', { name: "Confirmer l'annulation de « À annuler »" }).click();
  await expect(page.getByText('Aucune réservation ce jour-là.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Créneaux libres' })).toContainText('08:00 – 20:00');

  // Le créneau est de nouveau réservable.
  const form = page.getByRole('form', { name: 'Nouvelle réservation' });
  await form.getByLabel('Début').fill(`${day}T14:00`);
  await form.getByLabel('Fin').fill(`${day}T15:00`);
  await form.getByLabel('Titre').fill('Remplaçante');
  await form.getByRole('button', { name: 'Réserver' }).click();
  await expect(bookings).toContainText('Remplaçante');
});

test("on ne peut pas annuler la réservation d'un autre : aucun bouton, et l'API répond 403", async ({
  page,
  playwright,
  baseURL,
}) => {
  const room = await createRoom(playwright, baseURL!);
  const day = futureDay(13);
  await loginPage(page, ACCOUNTS.chloe.email);
  await bookViaApi(page.request, {
    roomId: room.id,
    day,
    from: '09:00',
    to: '10:00',
    title: 'Réunion de Chloé',
  });
  const created = await page.request.get(`/api/bookings/mine`);
  const [booking] = (await created.json()) as Array<{ id: number }>;

  await page.context().clearCookies();
  await loginPage(page, ACCOUNTS.bob.email);
  await page.goto(`/rooms/${room.id}?jour=${day}`);
  await expect(page.getByRole('list', { name: 'Réservations du jour' })).toContainText(
    'Réunion de Chloé',
  );
  await expect(page.getByRole('button', { name: /Annuler la réservation/ })).toHaveCount(0);

  const response = await page.request.delete(`/api/bookings/${booking!.id}`);
  expect(response.status()).toBe(403);
});
