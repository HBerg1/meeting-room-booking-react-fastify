import { expect, test } from '@playwright/test';
import { ACCOUNTS, PASSWORD } from './helpers.ts';

test('se connecter puis se déconnecter', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(ACCOUNTS.bob.email);
  await page.getByLabel('Mot de passe').fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();

  await expect(page.getByRole('heading', { name: 'Salles', exact: true })).toBeVisible();
  await expect(page.getByText('Bob Martin (utilisateur)')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
});

test('refuse un mauvais mot de passe avec un message clair', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(ACCOUNTS.bob.email);
  await page.getByLabel('Mot de passe').fill('mauvais-mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toHaveText('Email ou mot de passe incorrect.');
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
});

test('redirige un visiteur non connecté vers la connexion', async ({ page }) => {
  await page.goto('/mes-reservations');
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
});
