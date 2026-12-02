'use client';

import { useState, type FormEvent } from 'react';
import { useChat } from '../lib/useChat.ts';
import { ActionCard } from './ActionCard.tsx';

export function Chat({ userId, userName }: { userId: number; userName: string }) {
  const { items, busy, pending, send, decide, reset } = useChat(userId);
  const [text, setText] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value || busy || pending) return;
    setText('');
    void send(value);
  }

  return (
    <main>
      <h1>Réservation de salles</h1>
      <p className="hint">
        Connecté : {userName}{' '}
        <button type="button" onClick={reset} disabled={busy}>
          Nouvelle conversation
        </button>
      </p>
      <div role="log" aria-live="polite" aria-label="Conversation" className="log">
        {items.length === 0 && <p className="hint">Ex. « Réserve-moi une salle demain à 10 h ».</p>}
        {items.map((item) =>
          item.kind === 'action' ? (
            <ActionCard key={item.id} action={item} busy={busy} onDecide={(d) => void decide(d)} />
          ) : (
            <p
              key={item.id}
              className={`msg msg-${item.kind}`}
              role={item.kind === 'error' ? 'alert' : undefined}
            >
              {item.text}
            </p>
          ),
        )}
        {busy && <p className="hint">L'agent travaille…</p>}
      </div>
      <form onSubmit={submit}>
        <label htmlFor="message">Message</label>
        <input
          id="message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          autoComplete="off"
          disabled={busy || Boolean(pending)}
        />
        <button type="submit" disabled={busy || Boolean(pending) || !text.trim()}>
          Envoyer
        </button>
      </form>
    </main>
  );
}
