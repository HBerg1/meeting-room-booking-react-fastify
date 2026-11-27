import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api/client.ts';
import { ADMIN, BOB, mockApi, renderApp, UNAUTHENTICATED } from './test/mockApi.tsx';

describe('connexion et garde de routes', () => {
  it('affiche le titre du site et redirige un visiteur anonyme vers la connexion', async () => {
    mockApi({ 'GET /auth/me': UNAUTHENTICATED });
    renderApp('/');
    expect(screen.getByRole('heading', { level: 1, name: 'Réservation de salles' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeTruthy();
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('Mot de passe')).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it("connecte l'utilisateur, envoie les identifiants et affiche son nom et la navigation", async () => {
    const { calls } = mockApi({
      'GET /auth/me': UNAUTHENTICATED,
      'POST /auth/login': { body: BOB },
      'GET /rooms': { body: [] },
    });
    const user = userEvent.setup();
    renderApp('/');
    await user.type(await screen.findByLabelText('Email'), 'bob@example.test');
    await user.type(screen.getByLabelText('Mot de passe'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));

    expect(await screen.findByRole('heading', { name: 'Salles' })).toBeTruthy();
    expect(screen.getByText('Bob Martin (utilisateur)')).toBeTruthy();
    expect(calls.find((c) => c.path === '/auth/login')?.body).toEqual({
      email: 'bob@example.test',
      password: 'secret',
    });
    expect(screen.getByRole('link', { name: 'Mes réservations' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Administration' })).toBeNull();
  });

  it("affiche le message d'erreur de l'API quand la connexion échoue", async () => {
    mockApi({
      'GET /auth/me': UNAUTHENTICATED,
      'POST /auth/login': {
        status: 401,
        body: { error: { code: 'UNAUTHENTICATED', message: 'Email ou mot de passe incorrect.' } },
      },
    });
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(await screen.findByLabelText('Email'), 'bob@example.test');
    await user.type(screen.getByLabelText('Mot de passe'), 'faux');
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Email ou mot de passe incorrect.');
  });

  it("garde la session au rechargement (cookie valide) et montre l'entrée Administration à un admin", async () => {
    mockApi({ 'GET /auth/me': { body: ADMIN }, 'GET /rooms': { body: [] } });
    renderApp('/');
    expect(await screen.findByText('Alice Admin (admin)')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Administration' })).toBeTruthy();
  });

  it("déconnecte l'utilisateur et revient à la connexion", async () => {
    const { calls } = mockApi({
      'GET /auth/me': { body: BOB },
      'POST /auth/logout': { status: 204 },
    });
    const user = userEvent.setup();
    renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Se déconnecter' }));
    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeTruthy();
    await waitFor(() => expect(calls.some((c) => c.path === '/auth/logout')).toBe(true));
  });

  it("renvoie un utilisateur déjà connecté de /login vers l'accueil", async () => {
    mockApi({ 'GET /auth/me': { body: BOB }, 'GET /rooms': { body: [] } });
    renderApp('/login');
    expect(await screen.findByRole('heading', { name: 'Salles' })).toBeTruthy();
  });
});

describe('client API', () => {
  it("transforme une réponse d'erreur du contrat en ApiError", async () => {
    mockApi({
      'GET /rooms': {
        status: 409,
        body: {
          error: { code: 'BOOKING_CONFLICT', message: 'Pris.', details: { conflict: { id: 1 } } },
        },
      },
    });
    const { api } = await import('./api/client.ts');
    const error = await api('/rooms').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      code: 'BOOKING_CONFLICT',
      message: 'Pris.',
      details: { conflict: { id: 1 } },
    });
  });
});
