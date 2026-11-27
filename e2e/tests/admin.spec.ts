import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { ACCOUNTS, loginPage } from './helpers.ts';

test("une action réservée à l'admin est refusée à un utilisateur normal (écran et API)", async ({
  page,
}) => {
  await loginPage(page, ACCOUNTS.bob.email);

  await page.goto('/admin/salles');
  await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();
  await expect(page.getByRole('form', { name: 'Nouvelle salle' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0);

  const response = await page.request.post('/api/rooms', {
    data: { name: 'Salle pirate', capacity: 3 },
  });
  expect(response.status()).toBe(403);
  expect((await response.json()).error.code).toBe('FORBIDDEN');
});

test('un admin crée puis supprime une salle', async ({ page }) => {
  await loginPage(page, ACCOUNTS.admin.email);
  const name = `Salle admin ${randomUUID().slice(0, 8)}`;

  await page.goto('/');
  await page.getByRole('link', { name: 'Administration' }).click();
  await expect(page.getByRole('heading', { name: 'Administration des salles' })).toBeVisible();

  const form = page.getByRole('form', { name: 'Nouvelle salle' });
  await form.getByLabel('Nom').fill(name);
  await form.getByLabel('Capacité').fill('5');
  await form.getByRole('button', { name: 'Ajouter la salle' }).click();
  const list = page.getByRole('list', { name: 'Salles' });
  await expect(list).toContainText(name);

  await page.getByRole('button', { name: `Supprimer la salle « ${name} »` }).click();
  await page.getByRole('button', { name: `Confirmer la suppression de « ${name} »` }).click();
  await expect(list).not.toContainText(name);
});
