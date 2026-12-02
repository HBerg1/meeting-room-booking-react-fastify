'use client';

import { useCallback, useRef, useState } from 'react';
import type { AgentState } from '@booking/agent/agent.ts';
import { applyEvent, setActionStatus, type Item } from './items.ts';
import type { ChatRequest, StreamLine } from './protocol.ts';

export interface ChatState {
  items: Item[];
  busy: boolean;
  /** Écriture en attente d'une décision humaine. */
  pending: { id: string } | undefined;
  send(text: string): Promise<void>;
  decide(decision: 'approved' | 'rejected'): Promise<void>;
}

export function useChat(): ChatState {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ id: string } | undefined>();
  const agentState = useRef<AgentState>({ messages: [], iterations: 0 });
  const counter = useRef(0);
  const nextId = () => `m${(counter.current += 1)}`;

  const run = useCallback(async (request: ChatRequest) => {
    setBusy(true);
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!response.ok || !response.body) throw new Error(`Erreur ${response.status}`);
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
    } catch {
      setItems((prev) => [...prev, { kind: 'error', id: nextId(), text: 'La requête a échoué.' }]);
    } finally {
      setBusy(false);
    }

    function handle(line: StreamLine) {
      if (line.type === 'outcome') {
        agentState.current = line.state;
        if (line.status === 'max_iterations') {
          setItems((prev) => [
            ...prev,
            { kind: 'error', id: nextId(), text: "Trop d'étapes : l'agent s'est arrêté." },
          ]);
        }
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
      await run({ type: 'message', messages: agentState.current.messages, text });
    },
    [run],
  );

  const decide = useCallback(
    async (decision: 'approved' | 'rejected') => {
      const current = pending;
      if (!current) return;
      setPending(undefined);
      if (decision === 'rejected')
        setItems((prev) => setActionStatus(prev, current.id, 'rejected'));
      await run({ type: 'decision', state: agentState.current, decision });
    },
    [pending, run],
  );

  return { items, busy, pending, send, decide };
}
