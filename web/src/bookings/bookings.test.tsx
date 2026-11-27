import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Booking, Room } from '../api/types.ts';
import { BOB, mockApi, renderApp } from '../test/mockApi.tsx';

const ROOMS: Room[] = [
  { id: 1, name: 'Salle Atlas', capacity: 8 },
  { id: 2, name: 'Salle Borealis', capacity: 4 },
];

// Heure de Paris en janvier = UTC+1 : 09:00 local = 08:00Z.
const booking = (
  id: number,
  userId: number,
  from: string,
  to: string,
  title: string,
  roomId = 1,
  day = '16',
): Booking => ({
  id,
  roomId,
  userId,
  userName: userId === 2 ? 'Bob Martin' : 'Chloé Durand',
  title,
  startsAt: `2030-01-${day}T${from}:00.000Z`,
  endsAt: `2030-01-${day}T${to}:00.000Z`,
});

const ROOM_URL = '/rooms/1?jour=2030-01-16';

describe('réserver une salle', () => {
  it('envoie la réservation en UTC, puis recharge le calendrier', async () => {
    let list: Booking[] = [];
    const { calls } = mockApi({
      'GET /auth/me': { body: BOB },
      'GET /rooms': { body: ROOMS },
      'GET /rooms/1/bookings': () => ({ body: list }),
      'POST /bookings': ({ body }) => {
        list = [booking(10, 2, '08:00', '09:00', (body as { title: string }).title)];
        return { status: 201, body: list[0] };
      },
    });
    const user = userEvent.setup();
    renderApp(ROOM_URL);
    const form = await screen.findByRole('form', { name: 'Nouvelle réservation' });
    await user.type(within(form).getByLabelText('Titre'), 'Point équipe');
    await user.click(within(form).getByRole('button', { name: 'Réserver' }));

    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === '/bookings')).toBe(true),
    );
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      roomId: 1,
      startsAt: '2030-01-16T08:00:00.000Z',
      endsAt: '2030-01-16T09:00:00.000Z',
      title: 'Point équipe',
    });
    const dayList = await screen.findByRole('list', { name: 'Réservations du jour' });
    expect(dayList.textContent).toContain('Point équipe');
  });

  it('affiche le message de conflit avec le créneau déjà occupé en heure locale', async () => {
    mockApi({
      'GET /auth/me': { body: BOB },
      'GET /rooms': { body: ROOMS },
      'GET /rooms/1/bookings': { body: [] },
      'POST /bookings': {
        status: 409,
        body: {
          error: {
            code: 'BOOKING_CONFLICT',
            message: 'Ce créneau est déjà réservé pour cette salle.',
            details: {
              conflict: {
                id: 5,
                roomId: 1,
                startsAt: '2030-01-16T08:30:00.000Z',
                endsAt: '2030-01-16T09:30:00.000Z',
              },
            },
          },
        },
      },
    });
    const user = userEvent.setup();
    renderApp(ROOM_URL);
    const form = await screen.findByRole('form', { name: 'Nouvelle réservation' });
    await user.type(within(form).getByLabelText('Titre'), 'Autre');
    await user.click(within(form).getByRole('button', { name: 'Réserver' }));
    expect((await within(form).findByRole('alert')).textContent).toBe(
      'Ce créneau est déjà réservé pour cette salle. Créneau déjà occupé : 09:30 – 10:30.',
    );
  });
});

describe('modifier et annuler', () => {
  const baseRoutes = (list: () => Booking[]) => ({
    'GET /auth/me': { body: BOB },
    'GET /rooms': { body: ROOMS },
    'GET /rooms/1/bookings': () => ({ body: list() }),
  });

  it('ne propose Modifier / Annuler que sur ses propres réservations', async () => {
    mockApi(
      baseRoutes(() => [
        booking(1, 2, '08:00', '09:00', 'À moi'),
        booking(2, 3, '10:00', '11:00', 'À Chloé'),
      ]),
    );
    renderApp(ROOM_URL);
    expect(
      await screen.findByRole('button', { name: 'Annuler la réservation « À moi »' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Modifier la réservation « À moi »' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /À Chloé/ })).toBeNull();
  });

  it('annule une réservation puis recharge la liste', async () => {
    let list = [booking(1, 2, '08:00', '09:00', 'À annuler')];
    const { calls } = mockApi({
      ...baseRoutes(() => list),
      'DELETE /bookings/1': () => {
        list = [];
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    renderApp(ROOM_URL);
    await user.click(
      await screen.findByRole('button', { name: 'Annuler la réservation « À annuler »' }),
    );
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false); // un seul clic ne supprime rien
    await user.click(
      screen.getByRole('button', { name: "Confirmer l'annulation de « À annuler »" }),
    );
    expect(await screen.findByText('Aucune réservation ce jour-là.')).toBeTruthy();
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/bookings/1')).toBe(true);
  });

  it("renonce à l'annulation avec « Garder la réservation » sans appeler l'API", async () => {
    const { calls } = mockApi(baseRoutes(() => [booking(1, 2, '08:00', '09:00', 'Gardée')]));
    const user = userEvent.setup();
    renderApp(ROOM_URL);
    await user.click(
      await screen.findByRole('button', { name: 'Annuler la réservation « Gardée »' }),
    );
    await user.click(screen.getByRole('button', { name: 'Garder la réservation' }));
    expect(screen.getByRole('button', { name: 'Annuler la réservation « Gardée »' })).toBeTruthy();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it("affiche l'erreur quand l'annulation est refusée (réservation déjà commencée)", async () => {
    mockApi({
      ...baseRoutes(() => [booking(1, 2, '08:00', '09:00', 'En cours')]),
      'DELETE /bookings/1': {
        status: 409,
        body: {
          error: {
            code: 'BOOKING_STARTED',
            message: 'Cette réservation a déjà commencé : elle ne peut plus être annulée.',
          },
        },
      },
    });
    const user = userEvent.setup();
    renderApp(ROOM_URL);
    await user.click(
      await screen.findByRole('button', { name: 'Annuler la réservation « En cours »' }),
    );
    await user.click(
      screen.getByRole('button', { name: "Confirmer l'annulation de « En cours »" }),
    );
    expect((await screen.findByRole('alert')).textContent).toContain('déjà commencé');
    expect(
      screen.getByRole('button', { name: 'Annuler la réservation « En cours »' }),
    ).toBeTruthy();
  });

  it('modifie une réservation (PUT en UTC) puis ferme le formulaire', async () => {
    let list = [booking(1, 2, '08:00', '09:00', 'Ancien titre')];
    const { calls } = mockApi({
      ...baseRoutes(() => list),
      'PUT /bookings/1': ({ body }) => {
        list = [booking(1, 2, '08:00', '09:00', (body as { title: string }).title)];
        return { body: list[0] };
      },
    });
    const user = userEvent.setup();
    renderApp(ROOM_URL);
    await user.click(
      await screen.findByRole('button', { name: 'Modifier la réservation « Ancien titre »' }),
    );
    const form = screen.getByRole('form', { name: 'Modifier la réservation « Ancien titre »' });
    const title = within(form).getByLabelText('Titre');
    await user.clear(title);
    await user.type(title, 'Nouveau titre');
    await user.click(within(form).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() =>
      expect(screen.queryByRole('form', { name: /Modifier la réservation/ })).toBeNull(),
    );
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      startsAt: '2030-01-16T08:00:00.000Z',
      endsAt: '2030-01-16T09:00:00.000Z',
      title: 'Nouveau titre',
    });
    expect(screen.getByText(/Nouveau titre/)).toBeTruthy();
  });
});

describe('mes réservations', () => {
  it('liste mes réservations à venir avec le nom de la salle', async () => {
    mockApi({
      'GET /auth/me': { body: BOB },
      'GET /rooms': { body: ROOMS },
      'GET /bookings/mine': {
        body: [
          booking(1, 2, '08:00', '09:00', 'Atlas du matin', 1),
          booking(2, 2, '13:00', '14:30', 'Revue', 2, '17'),
        ],
      },
    });
    renderApp('/mes-reservations');
    const list = await screen.findByRole('list', { name: 'Mes réservations à venir' });
    await waitFor(() => expect(list.textContent).toContain('Salle Atlas'));
    expect(list.textContent).toContain('Atlas du matin');
    expect(list.textContent).toContain('Salle Borealis');
    expect(list.textContent).toContain('14:00 – 15:30'); // 13:00Z–14:30Z en heure de Paris
  });

  it("affiche un message quand il n'y a aucune réservation, et permet d'annuler", async () => {
    let list = [booking(1, 2, '08:00', '09:00', 'À annuler')];
    mockApi({
      'GET /auth/me': { body: BOB },
      'GET /rooms': { body: ROOMS },
      'GET /bookings/mine': () => ({ body: list }),
      'DELETE /bookings/1': () => {
        list = [];
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    renderApp('/mes-reservations');
    await user.click(
      await screen.findByRole('button', { name: 'Annuler la réservation « À annuler »' }),
    );
    await user.click(
      screen.getByRole('button', { name: "Confirmer l'annulation de « À annuler »" }),
    );
    expect(await screen.findByText("Vous n'avez aucune réservation à venir.")).toBeTruthy();
  });
});
