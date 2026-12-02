import { describe, expect, it } from 'vitest';
import { applyEvent, setActionStatus, type Item } from '../lib/items.ts';

let n = 0;
const nextId = () => `id${(n += 1)}`;
const input = { roomId: 1 };

describe('applyEvent', () => {
  it('ajoute le texte de l’assistant', () => {
    expect(applyEvent([], { type: 'text', text: 'Bonjour' }, nextId)).toMatchObject([
      { kind: 'assistant', text: 'Bonjour' },
    ]);
  });

  it('suit une action de la requête au résultat', () => {
    let items: Item[] = [];
    items = applyEvent(
      items,
      { type: 'tool_call', id: 't', name: 'list_rooms', input: {} },
      nextId,
    );
    expect(items).toMatchObject([{ kind: 'action', status: 'running' }]);
    items = applyEvent(
      items,
      { type: 'tool_result', id: 't', name: 'list_rooms', text: '[]', isError: false },
      nextId,
    );
    expect(items).toMatchObject([{ status: 'done', result: '[]' }]);
  });

  it('marque une erreur d’outil', () => {
    const items = applyEvent(
      applyEvent([], { type: 'tool_call', id: 't', name: 'x', input }, nextId),
      { type: 'tool_result', id: 't', name: 'x', text: 'boom', isError: true },
      nextId,
    );
    expect(items).toMatchObject([{ status: 'error' }]);
  });

  it('une écriture attend la confirmation, puis repasse en cours sans doublon', () => {
    let items = applyEvent(
      [],
      { type: 'confirmation_required', id: 'w', name: 'create_booking', input },
      nextId,
    );
    expect(items).toMatchObject([{ status: 'awaiting' }]);
    items = applyEvent(
      items,
      { type: 'tool_call', id: 'w', name: 'create_booking', input },
      nextId,
    );
    expect(items).toHaveLength(1);
    expect(items).toMatchObject([{ status: 'running' }]);
  });

  it('un refus humain reste « refusé » malgré le tool_result d’erreur', () => {
    let items = applyEvent(
      [],
      { type: 'confirmation_required', id: 'w', name: 'create_booking', input },
      nextId,
    );
    items = setActionStatus(items, 'w', 'rejected');
    items = applyEvent(
      items,
      { type: 'tool_result', id: 'w', name: 'create_booking', text: 'refusé', isError: true },
      nextId,
    );
    expect(items).toMatchObject([{ status: 'rejected', result: 'refusé' }]);
  });
});
