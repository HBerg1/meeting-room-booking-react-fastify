import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chat } from '../components/Chat.tsx';
import type { AgentState } from '@booking/agent/agent.ts';
import type { StreamLine } from '../lib/protocol.ts';

const state: AgentState = { messages: [], iterations: 1 };
const booking = {
  roomId: 1,
  startsAt: '2030-01-16T09:00:00Z',
  endsAt: '2030-01-16T10:00:00Z',
  title: 'Point',
};

function ndjson(lines: StreamLine[]): Response {
  return new Response(lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
}

afterEach(() => vi.unstubAllGlobals());

describe('Chat', () => {
  it('montre les actions de l’agent et exige une confirmation avant d’écrire', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        ndjson([
          { type: 'tool_call', id: 'a', name: 'check_availability', input: {} },
          {
            type: 'tool_result',
            id: 'a',
            name: 'check_availability',
            text: '{"availableRooms":[]}',
            isError: false,
          },
          { type: 'confirmation_required', id: 'w', name: 'create_booking', input: booking },
          { type: 'outcome', status: 'confirmation_required', state },
        ]),
      )
      .mockResolvedValueOnce(
        ndjson([
          { type: 'tool_call', id: 'w', name: 'create_booking', input: booking },
          {
            type: 'tool_result',
            id: 'w',
            name: 'create_booking',
            text: '{"id":1}',
            isError: false,
          },
          { type: 'text', text: 'Salle réservée.' },
          { type: 'outcome', status: 'done', state },
        ]),
      );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<Chat />);

    await user.type(screen.getByLabelText('Message'), 'Réserve-moi une salle demain à 10 h');
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));

    expect(await screen.findByRole('button', { name: 'Confirmer' })).toHaveProperty(
      'disabled',
      false,
    );
    expect(
      screen.getByRole('article', { name: 'Action : Vérifier les disponibilités' }),
    ).toBeDefined();
    expect(screen.getByText(/En attente de confirmation/)).toBeDefined();
    // Tant que l'humain n'a pas décidé : un seul appel, la saisie est bloquée.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Message')).toHaveProperty('disabled', true);

    await user.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(await screen.findByText('Salle réservée.')).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toMatchObject({
      type: 'decision',
      decision: 'approved',
    });
    expect(screen.queryByRole('button', { name: 'Confirmer' })).toBeNull();
  });

  it('« Refuser » envoie le refus et marque l’action comme refusée', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        ndjson([
          { type: 'confirmation_required', id: 'w', name: 'create_booking', input: booking },
          { type: 'outcome', status: 'confirmation_required', state },
        ]),
      )
      .mockResolvedValueOnce(
        ndjson([
          { type: 'tool_result', id: 'w', name: 'create_booking', text: 'refusé', isError: true },
          { type: 'text', text: 'Très bien.' },
          { type: 'outcome', status: 'done', state },
        ]),
      );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<Chat />);
    await user.type(screen.getByLabelText('Message'), 'Réserve');
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));
    await user.click(await screen.findByRole('button', { name: 'Refuser' }));

    expect(await screen.findByText('Très bien.')).toBeDefined();
    expect(screen.getByText('Refusée')).toBeDefined();
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body).decision).toBe('rejected');
  });

  it('affiche une alerte si la requête échoue', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('réseau')));
    const user = userEvent.setup();
    render(<Chat />);
    await user.type(screen.getByLabelText('Message'), 'Salut');
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('La requête a échoué.'),
    );
  });
});
