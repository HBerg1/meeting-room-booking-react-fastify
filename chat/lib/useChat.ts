'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { applyEvent, setActionStatus, type Item } from './items.ts';
import type { ChatRequest, StreamLine } from './protocol.ts';

export interface ChatState {
  items: Item[];
  busy: boolean;
  /** Écriture en attente d'une décision humaine. */
  pending: { id: string } | undefined;
  send(text: string): Promise<void>;
  decide(decision: 'approved' | 'rejected'): Promise<void>;
  reset(): void;
}

interface Saved {
  items: Item[];
  token: string | undefined;
}

const storageKey = (userId: number) => `chat:${userId}`;

/** Message affiché pour une réponse d'erreur du serveur. */
export function httpErrorText(status: number, retryAfter: string | null): string {
  if (status === 401) return 'Session expirée : reconnectez-vous puis rechargez la page.';
  if (status === 429) {
    return `Trop de requêtes. Réessayez dans ${retryAfter ?? 'quelques'} secondes.`;
  }
  if (status === 403) return 'La conversation a expiré : renvoyez votre demande.';
  if (status === 409) return 'Cette action a déjà été traitée.';
  return 'La requête a échoué.';
}

/** Erreur dont le message est destiné à l'utilisateur ; toute autre erreur reste générique. */
class ChatHttpError extends Error {}

const pendingOf = (items: Item[]) => {
  const waiting = items.find((i) => i.kind === 'action' && i.status === 'awaiting');
  return waiting ? { id: waiting.id } : undefined;
};

export function useChat(userId: number): ChatState {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ id: string } | undefined>();
  // Jeton signé par le serveur : le navigateur le transporte sans pouvoir le lire ni le modifier.
  const token = useRef<string | undefined>(undefined);
  const counter = useRef(0);
  const [hydrated, setHydrated] = useState(false);
  const nextId = () => `m${(counter.current += 1)}`;

  // Reprise de la conversation de l'onglet (sessionStorage : propre à l'onglet et à l'utilisateur).
  /* eslint-disable react-hooks/set-state-in-effect --
     Lecture d'un stockage du navigateur, impossible au rendu serveur : on la fait une fois après
     l'hydratation, sinon le HTML serveur et le premier rendu client divergeraient. */
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey(userId));
      if (raw) {
        const saved = JSON.parse(raw) as Saved;
        token.current = saved.token;
        counter.current = saved.items.length + 1000;
        setItems(saved.items);
        setPending(pendingOf(saved.items));
      }
    } catch {
      sessionStorage.removeItem(storageKey(userId));
    }
    setHydrated(true);
  }, [userId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    // Tant que la conversation n'est pas relue, on n'écrit rien (sinon on l'écraserait).
    if (!hydrated) return;
    if (items.length === 0) {
      sessionStorage.removeItem(storageKey(userId));
      return;
    }
    const saved: Saved = { items, token: token.current };
    sessionStorage.setItem(storageKey(userId), JSON.stringify(saved));
  }, [items, userId, hydrated]);

  const run = useCallback(async (request: ChatRequest) => {
    setBusy(true);
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!response.ok || !response.body) {
        if (response.status === 403) {
          // Jeton refusé ou expiré : on repart d'une conversation vierge côté agent.
          token.current = undefined;
          setPending(undefined);
          setItems((prev) =>
            prev.map((i) =>
              i.kind === 'action' && i.status === 'awaiting' ? { ...i, status: 'error' } : i,
            ),
          );
        }
        throw new ChatHttpError(
          httpErrorText(response.status, response.headers.get('Retry-After')),
        );
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        let newline: number;
        while ((newline = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (line) handle(JSON.parse(line) as StreamLine);
        }
      }
    } catch (error) {
      const text = error instanceof ChatHttpError ? error.message : 'La requête a échoué.';
      setItems((prev) => [...prev, { kind: 'error', id: nextId(), text }]);
    } finally {
      setBusy(false);
    }

    function handle(line: StreamLine) {
      if (line.type === 'outcome') {
        token.current = line.token;
        if (line.status === 'max_iterations') {
          setItems((prev) => [
            ...prev,
            { kind: 'error', id: nextId(), text: "Trop d'étapes : l'agent s'est arrêté." },
          ]);
        }
        // Force l'enregistrement du nouveau jeton même si la liste d'éléments n'a pas changé.
        setItems((prev) => [...prev]);
        return;
      }
      if (line.type === 'error') {
        setItems((prev) => [...prev, { kind: 'error', id: nextId(), text: line.message }]);
        return;
      }
      if (line.type === 'confirmation_required') setPending({ id: line.id });
      setItems((prev) => applyEvent(prev, line, nextId));
    }
  }, []);

  const send = useCallback(
    async (text: string) => {
      setItems((prev) => [...prev, { kind: 'user', id: `u${(counter.current += 1)}`, text }]);
      await run({ type: 'message', token: token.current, text });
    },
    [run],
  );

  const decide = useCallback(
    async (decision: 'approved' | 'rejected') => {
      const current = pending;
      if (!current || !token.current) return;
      setPending(undefined);
      if (decision === 'rejected')
        setItems((prev) => setActionStatus(prev, current.id, 'rejected'));
      await run({ type: 'decision', token: token.current, decision });
    },
    [pending, run],
  );

  const reset = useCallback(() => {
    token.current = undefined;
    setItems([]);
    setPending(undefined);
    sessionStorage.removeItem(storageKey(userId));
  }, [userId]);

  return { items, busy, pending, send, decide, reset };
}
