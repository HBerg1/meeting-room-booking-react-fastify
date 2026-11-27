import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Room } from '../api/types.ts';
import { ADMIN, BOB, mockApi, renderApp } from '../test/mockApi.tsx';

const ROOMS: Room[] = [
  { id: 1, name: 'Salle Atlas', capacity: 8 },
  { id: 2, name: 'Salle Borealis', capacity: 4 },
];

describe("accès à l'administration", () => {
  it("affiche « Accès refusé » à un utilisateur simple, sans appeler l'API des salles", async () => {
    const { calls } = mockApi({ 'GET /auth/me': { body: BOB } });
    renderApp('/admin/salles');
    expect(await screen.findByRole('heading', { name: 'Accès refusé' })).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Nouvelle salle' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Administration' })).toBeNull();
    expect(calls.map((c) => c.path)).toEqual(['/auth/me']);
  });

  it('redirige un visiteur anonyme vers la connexion', async () => {
    mockApi({
      'GET /auth/me': {
        status: 401,
        body: { error: { code: 'UNAUTHENTICATED', message: 'Authentification requise.' } },
      },
    });
    renderApp('/admin/salles');
    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeTruthy();
  });
});

describe('gestion des salles (admin)', () => {
  it('liste les salles et permet de naviguer depuis le menu', async () => {
    mockApi({ 'GET /auth/me': { body: ADMIN }, 'GET /rooms': { body: ROOMS } });
    renderApp('/admin/salles');
    const list = await screen.findByRole('list', { name: 'Salles' });
    expect(list.textContent).toContain('Salle Atlas');
    expect(list.textContent).toContain('4 places');
    expect(screen.getByRole('link', { name: 'Administration' })).toBeTruthy();
  });

  it('crée une salle (capacité envoyée comme nombre) puis recharge la liste', async () => {
    let rooms = [...ROOMS];
    const { calls } = mockApi({
      'GET /auth/me': { body: ADMIN },
      'GET /rooms': () => ({ body: rooms }),
      'POST /rooms': ({ body }) => {
        const created = { id: 3, ...(body as { name: string; capacity: number }) };
        rooms = [...rooms, created];
        return { status: 201, body: created };
      },
    });
    const user = userEvent.setup();
    renderApp('/admin/salles');
    const form = await screen.findByRole('form', { name: 'Nouvelle salle' });
    await user.type(within(form).getByLabelText('Nom'), 'Salle Delta');
    await user.type(within(form).getByLabelText('Capacité'), '6');
    await user.click(within(form).getByRole('button', { name: 'Ajouter la salle' }));

    await waitFor(() =>
      expect(screen.getByRole('list', { name: 'Salles' }).textContent).toContain('Salle Delta'),
    );
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: 'Salle Delta',
      capacity: 6,
    });
    expect((within(form).getByLabelText('Nom') as HTMLInputElement).value).toBe('');
  });

  it("affiche le message de l'API quand le nom est déjà pris", async () => {
    mockApi({
      'GET /auth/me': { body: ADMIN },
      'GET /rooms': { body: ROOMS },
      'POST /rooms': {
        status: 409,
        body: { error: { code: 'ROOM_NAME_TAKEN', message: 'Une salle porte déjà ce nom.' } },
      },
    });
    const user = userEvent.setup();
    renderApp('/admin/salles');
    const form = await screen.findByRole('form', { name: 'Nouvelle salle' });
    await user.type(within(form).getByLabelText('Nom'), 'Salle Atlas');
    await user.type(within(form).getByLabelText('Capacité'), '3');
    await user.click(within(form).getByRole('button', { name: 'Ajouter la salle' }));
    expect((await within(form).findByRole('alert')).textContent).toBe(
      'Une salle porte déjà ce nom.',
    );
  });

  it('modifie une salle', async () => {
    let rooms = [...ROOMS];
    const { calls } = mockApi({
      'GET /auth/me': { body: ADMIN },
      'GET /rooms': () => ({ body: rooms }),
      'PUT /rooms/2': ({ body }) => {
        rooms = [ROOMS[0]!, { id: 2, ...(body as { name: string; capacity: number }) }];
        return { body: rooms[1] };
      },
    });
    const user = userEvent.setup();
    renderApp('/admin/salles');
    await user.click(
      await screen.findByRole('button', { name: 'Modifier la salle « Salle Borealis »' }),
    );
    const form = screen.getByRole('form', { name: 'Modifier la salle « Salle Borealis »' });
    const capacity = within(form).getByLabelText('Capacité');
    await user.clear(capacity);
    await user.type(capacity, '10');
    await user.click(within(form).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() =>
      expect(screen.getByRole('list', { name: 'Salles' }).textContent).toContain('10 places'),
    );
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      name: 'Salle Borealis',
      capacity: 10,
    });
  });

  it('supprime une salle en deux temps (confirmation)', async () => {
    let rooms = [...ROOMS];
    const { calls } = mockApi({
      'GET /auth/me': { body: ADMIN },
      'GET /rooms': () => ({ body: rooms }),
      'DELETE /rooms/2': () => {
        rooms = [ROOMS[0]!];
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    renderApp('/admin/salles');
    await user.click(
      await screen.findByRole('button', { name: 'Supprimer la salle « Salle Borealis »' }),
    );
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false); // un seul clic ne supprime rien
    await user.click(
      screen.getByRole('button', { name: 'Confirmer la suppression de « Salle Borealis »' }),
    );
    await waitFor(() =>
      expect(screen.getByRole('list', { name: 'Salles' }).textContent).not.toContain('Borealis'),
    );
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
  });

  it('affiche le refus de suppression quand la salle a des réservations à venir', async () => {
    mockApi({
      'GET /auth/me': { body: ADMIN },
      'GET /rooms': { body: ROOMS },
      'DELETE /rooms/1': {
        status: 409,
        body: {
          error: {
            code: 'ROOM_HAS_BOOKINGS',
            message:
              'Cette salle a des réservations en cours ou à venir : annulez-les avant de la supprimer.',
            details: { bookings: 2 },
          },
        },
      },
    });
    const user = userEvent.setup();
    renderApp('/admin/salles');
    await user.click(
      await screen.findByRole('button', { name: 'Supprimer la salle « Salle Atlas »' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Confirmer la suppression de « Salle Atlas » '.trim() }),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'réservations en cours ou à venir',
    );
    expect(screen.getByRole('button', { name: 'Supprimer la salle « Salle Atlas »' })).toBeTruthy();
  });
});
