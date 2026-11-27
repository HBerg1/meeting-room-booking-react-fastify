import { expect, test } from '@playwright/test';
import { ACCOUNTS, apiSession, bookViaApi, createRoom, futureDay, loginPage } from './helpers.ts';

test('refuse un créneau en conflit avec un message clair, mais accepte un créneau qui touche', async ({
  page,
  playwright,
  baseURL,
}) => {
  const room = await createRoom(playwright, baseURL!);
  const day = futureDay(11);

  // Chloé réserve 09:00-10:00 par l'API ; Bob tente ensuite par l'écran.
  const chloe = await apiSession(playwright, baseURL!, ACCOUNTS.chloe.email);
  await bookViaApi(chloe, {
    roomId: room.id,
    day,
    from: '09:00',
    to: '10:00',
    title: 'Réunion de Chloé',
  });
  await chloe.dispose();

  await loginPage(page, ACCOUNTS.bob.email);
  await page.goto(`/rooms/${room.id}?jour=${day}`);
  const form = page.getByRole('form', { name: 'Nouvelle réservation' });

  await form.getByLabel('Début').fill(`${day}T09:30`);
  await form.getByLabel('Fin').fill(`${day}T10:30`);
  await form.getByLabel('Titre').fill('Réunion de Bob');
  await form.getByRole('button', { name: 'Réserver' }).click();

  const alert = form.getByRole('alert');
  await expect(alert).toContainText('Ce créneau est déjà réservé pour cette salle.');
  await expect(alert).toContainText('09:00 – 10:00');
  await expect(page.getByRole('list', { name: 'Réservations du jour' })).not.toContainText(
    'Réunion de Bob',
  );

  // Un créneau qui commence exactement à la fin de l'autre est accepté.
  await form.getByLabel('Début').fill(`${day}T10:00`);
  await form.getByLabel('Fin').fill(`${day}T11:00`);
  await form.getByRole('button', { name: 'Réserver' }).click();
  await expect(form.getByRole('alert')).toHaveCount(0);
  const bookings = page.getByRole('list', { name: 'Réservations du jour' });
  await expect(bookings).toContainText('10:00 – 11:00');
  await expect(bookings).toContainText('Réunion de Bob');
  await expect(bookings).toContainText('Réunion de Chloé');
});
