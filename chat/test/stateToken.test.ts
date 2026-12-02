import { describe, expect, it } from 'vitest';
import type { AgentState } from '@booking/agent/agent.ts';
import { requireStateSecret, signState, TOKEN_TTL_MS, verifyState } from '../lib/stateToken.ts';

const SECRET = 'a'.repeat(40);
const UID = 2;
const now = new Date('2030-01-15T08:00:00Z');
const state: AgentState = {
  messages: [
    { role: 'user', content: 'Réserve' },
    {
      role: 'assistant',
      content: [{ type: 'tool_use', id: 'w', name: 'create_booking', input: { roomId: 1 } }],
    },
  ],
  turn: {
    toolUses: [{ type: 'tool_use', id: 'w', name: 'create_booking', input: { roomId: 1 } }],
    results: [],
  },
  iterations: 1,
};

describe('signState / verifyState', () => {
  it('restitue l’état signé', () => {
    expect(verifyState(signState(state, UID, SECRET, now), UID, SECRET, now)).toEqual(state);
  });

  it('rejette un mauvais secret', () => {
    expect(
      verifyState(signState(state, UID, SECRET, now), UID, 'b'.repeat(40), now),
    ).toBeUndefined();
  });

  it('rejette un état modifié, même avec la signature d’origine', () => {
    const [payload, signature] = signState(state, UID, SECRET, now).split('.');
    const forged = JSON.parse(Buffer.from(payload!, 'base64url').toString());
    forged.state.turn.toolUses[0].input.roomId = 2;
    const tampered = `${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${signature}`;
    expect(verifyState(tampered, UID, SECRET, now)).toBeUndefined();
  });

  it('rejette une signature absente, tronquée ou un jeton mal formé', () => {
    const token = signState(state, UID, SECRET, now);
    for (const bad of ['', 'abc', `${token}.x`, token.slice(0, -2), token.split('.')[0]!]) {
      expect(verifyState(bad, UID, SECRET, now)).toBeUndefined();
    }
  });

  it('expire après TOKEN_TTL_MS, pas avant', () => {
    const token = signState(state, UID, SECRET, now);
    expect(verifyState(token, UID, SECRET, new Date(now.getTime() + TOKEN_TTL_MS))).toBeDefined();
    expect(
      verifyState(token, UID, SECRET, new Date(now.getTime() + TOKEN_TTL_MS + 1)),
    ).toBeUndefined();
  });

  it('rejette un jeton daté du futur', () => {
    const token = signState(state, UID, SECRET, new Date(now.getTime() + 3_600_000));
    expect(verifyState(token, UID, SECRET, now)).toBeUndefined();
  });

  it('rejette un état signé mais de forme invalide', () => {
    const bad = signState({ messages: 'x' } as unknown as AgentState, UID, SECRET, now);
    expect(verifyState(bad, UID, SECRET, now)).toBeUndefined();
  });
});

describe('lien avec l’utilisateur', () => {
  it('refuse un jeton émis pour un autre utilisateur', () => {
    const token = signState(state, UID, SECRET, now);
    expect(verifyState(token, UID + 1, SECRET, now)).toBeUndefined();
  });

  it('refuse un jeton dont l’identifiant a été réécrit', () => {
    const [payload, signature] = signState(state, UID, SECRET, now).split('.');
    const forged = JSON.parse(Buffer.from(payload!, 'base64url').toString());
    forged.uid = 3;
    const tampered = `${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${signature}`;
    expect(verifyState(tampered, 3, SECRET, now)).toBeUndefined();
  });
});

describe('requireStateSecret', () => {
  it('exige un secret d’au moins 32 caractères', () => {
    expect(() => requireStateSecret(undefined)).toThrow('CHAT_STATE_SECRET');
    expect(() => requireStateSecret('court')).toThrow('CHAT_STATE_SECRET');
    expect(requireStateSecret(SECRET)).toBe(SECRET);
  });
});
