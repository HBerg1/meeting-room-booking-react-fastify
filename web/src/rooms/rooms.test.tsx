import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Booking, Room } from '../api/types.ts';
import { BOB, mockApi, renderApp } from '../test/mockApi.tsx';

const ROOMS: Room[] = [
  { id: 1, name: 'Salle Atlas', capacity: 8 },
  { id: 2, name: 'Salle Borealis', capacity: 4 },
];

const booking = (
  id: number,
  from: string,
  to: string,
  title: string,
  userName: string,
): Booking => ({
  id,
  roomId: 1,
  userId: 3,
  userName,
  title,
  startsAt: `2030-01-16T${from}:00.000Z`,
  endsAt: `2030-01-16T${to}:00.000Z`,
});

describe('liste des salles', () => {
  it('affiche les salles avec leur capacité et un lien vers chacune', async () => {
    mockApi({ 'GET /auth/me': { body: BOB }, 'GET /rooms': { body: ROOMS } });
    renderApp('/');
    const link = await screen.findByRole('link', { name: 'Salle Atlas' });
    expect(link.getAttribute('href')).toBe('/rooms/1');
    expect(screen.getByText(/8 places/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Salle Borealis' })).toBeTruthy();
  });

  it("affiche un message quand il n'y a aucune salle, et l'erreur de l'API sinon", async () => {
    mockApi({ 'GET /auth/me': { body: BOB }, 'GET /rooms': { body: [] } });
    renderApp('/');
    expect(await screen.findByText('Aucune salle pour le moment.')).toBeTruthy();
  });

  it("signale une erreur de l'API", async () => {
    mockApi({
      'GET /auth/me': { body: BOB },
      'GET /rooms': {
        status: 500,
        body: { error: { code: 'INTERNAL_ERROR', message: 'Erreur interne du serveur.' } },
      },
    });
    renderApp('/');
    expect((await screen.findByRole('alert')).textContent).toBe('Erreur interne du serveur.');
  });
});

describe("calendrier d'une salle", () => {
  const routes = (bookings: Booking[]) => ({
    'GET /auth/me': { body: BOB },
    'GET /rooms': { body: ROOMS },
    'GET /rooms/1/bookings': { body: bookings },
  });

  it('affiche les réservations du jour (heure locale, titre, auteur) et les créneaux libres', async () => {
    mockApi(
      routes([
        booking(1, '08:00', '09:00', 'Point équipe', 'Chloé Durand'),
        booking(2, '12:00', '13:00', 'Déjeuner client', 'Alice Admin'),
      ]),
    );
    renderApp('/rooms/1?jour=2030-01-16');
    expect(await screen.findByRole('heading', { name: 'Salle Atlas' })).toBeTruthy();

    const bookings = await screen.findByRole('list', { name: 'Réservations du jour' });
    expect(bookings.textContent).toContain('09:00 – 10:00');
    expect(bookings.textContent).toContain('Point équipe');
    expect(bookings.textContent).toContain('Chloé Durand');
    expect(bookings.textContent).toContain('13:00 – 14:00'); // 12:00Z en heure de Paris (UTC+1)

    const free = await screen.findByRole('list', { name: 'Créneaux libres' });
    expect(free.textContent).toContain('08:00 – 09:00');
    expect(free.textContent).toContain('10:00 – 13:00');
    expect(free.textContent).toContain('14:00 – 20:00');
  });

  it("interroge l'API avec la fenêtre du jour choisi (minuit local -> minuit local, en UTC)", async () => {
    const { calls } = mockApi(routes([]));
    renderApp('/rooms/1?jour=2030-02-01');
    const dayInput = await screen.findByLabelText('Jour');
    fireEvent.change(dayInput, { target: { value: '2030-01-16' } });

    await waitFor(() => {
      const last = calls.filter((c) => c.path === '/rooms/1/bookings').at(-1);
      expect(last?.search).toBe(
        '?from=2030-01-15T23%3A00%3A00.000Z&to=2030-01-16T23%3A00%3A00.000Z',
      );
    });
    expect(await screen.findByText('Aucune réservation ce jour-là.')).toBeTruthy();
  });

  it('indique une salle introuvable', async () => {
    mockApi({
      'GET /auth/me': { body: BOB },
      'GET /rooms': { body: ROOMS },
      'GET /rooms/99/bookings': { body: [] },
    });
    renderApp('/rooms/99');
    expect(await screen.findByRole('heading', { name: 'Salle introuvable' })).toBeTruthy();
  });
});
