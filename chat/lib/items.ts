import type { AgentEvent } from '@booking/agent/agent.ts';

export type ActionStatus = 'running' | 'awaiting' | 'done' | 'error' | 'rejected';

export type Item =
  | { kind: 'user'; id: string; text: string }
  | { kind: 'assistant'; id: string; text: string }
  | { kind: 'error'; id: string; text: string }
  | {
      kind: 'action';
      id: string;
      name: string;
      input: unknown;
      status: ActionStatus;
      result?: string;
    };

const upsertAction = (
  items: Item[],
  id: string,
  update: (a: Extract<Item, { kind: 'action' }>) => Item,
) => {
  const index = items.findIndex((i) => i.kind === 'action' && i.id === id);
  return index === -1
    ? undefined
    : items.map((item, i) => (i === index ? update(item as never) : item));
};

/** Applique un événement de l'agent à la liste affichée (fonction pure). */
export function applyEvent(items: Item[], event: AgentEvent, nextId: () => string): Item[] {
  switch (event.type) {
    case 'text':
      return [...items, { kind: 'assistant', id: nextId(), text: event.text }];
    case 'tool_call':
      return (
        upsertAction(items, event.id, (a) => ({ ...a, input: event.input, status: 'running' })) ?? [
          ...items,
          { kind: 'action', id: event.id, name: event.name, input: event.input, status: 'running' },
        ]
      );
    case 'confirmation_required':
      return [
        ...items,
        { kind: 'action', id: event.id, name: event.name, input: event.input, status: 'awaiting' },
      ];
    case 'tool_result':
      return (
        upsertAction(items, event.id, (a) => ({
          ...a,
          result: event.text,
          // Un refus humain reste un refus, même si l'agent le journalise comme erreur d'outil.
          status: a.status === 'rejected' ? 'rejected' : event.isError ? 'error' : 'done',
        })) ?? items
      );
  }
}

export function setActionStatus(items: Item[], id: string, status: ActionStatus): Item[] {
  return items.map((i) => (i.kind === 'action' && i.id === id ? { ...i, status } : i));
}
