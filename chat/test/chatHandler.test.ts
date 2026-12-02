import { describe, expect, it, vi } from 'vitest';
import type { AssistantBlock, ToolHost } from '@booking/agent/agent.ts';
import type { AuthResult, ChatUser } from '../lib/auth.ts';
import {
  createChatHandler,
  type ChatHandlerOptions,
  type OpenSession,
} from '../lib/chatHandler.ts';
import type { StreamLine } from '../lib/protocol.ts';
import { createLimiter, createOnce } from '../lib/rateLimit.ts';
import { signState } from '../lib/stateToken.ts';

const SECRET = 'a'.repeat(40);
const ORIGIN = 'http://localhost:3200';
const BOB: ChatUser = { id: 2, name: 'Bob' };
const CHLOE: ChatUser = { id: 3, name: 'Chloé' };
const booking = {
  roomId: 1,
  startsAt: '2030-01-16T09:00:00Z',
  endsAt: '2030-01-16T10:00:00Z',
  title: 'Point',
};

/** Options par défaut : Bob connecté, limites larges ; chaque test peut les surcharger. */
function options(overrides: Partial<ChatHandlerOptions> = {}): ChatHandlerOptions {
  const once = createOnce(60_000);
  return {
    getSecret: () => SECRET,
    authenticate: async (): Promise<AuthResult> => ({ status: 'ok', user: BOB }),
    perMinute: createLimiter({ max: 100, windowMs: 60_000 }),
    daily: createLimiter({ max: 100, windowMs: 86_400_000 }),
    consumeOnce: once.consume,
    ...overrides,
  };
}

function fakeSession(script: AssistantBlock[][]) {
  const callTool = vi.fn(async () => ({ text: '{"id":1}', isError: false }));
  const host: ToolHost = {
    listTools: async () => [{ name: 'create_booking', inputSchema: {} }],
    callTool,
  };
  const close = vi.fn(async () => undefined);
  const users: ChatUser[] = [];
  const open: OpenSession = async (user) => {
    users.push(user);
    return {
      deps: { llm: { complete: async () => script.shift() ?? [] }, host, system: 's' },
      close,
    };
  };
  return { open, callTool, close, users };
}

const post = (
  handler: (r: Request) => Promise<Response>,
  body: unknown,
  headers: Record<string, string | null> = { origin: ORIGIN },
) => {
  const h = new Headers();
  for (const [k, v] of Object.entries(headers)) if (v !== null) h.set(k, v);
  return handler(
    new Request(`${ORIGIN}/api/chat`, {
      method: 'POST',
      headers: h,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
};

async function lines(response: Response): Promise<StreamLine[]> {
  return (await response.text())
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as StreamLine);
}
const tokenOf = (line: StreamLine | undefined) => {
  if (line?.type !== 'outcome') throw new Error('outcome attendu');
  return line.token;
};
const errorCode = async (response: Response) => (await response.json()).error.code as string;

describe('POST /api/chat : validation', () => {
  it('renvoie 400 sur un JSON invalide ou un corps hors schéma, sans ouvrir de session', async () => {
    const open = vi.fn();
    const handler = createChatHandler(open, options());
    expect((await post(handler, '{pas du json')).status).toBe(400);
    expect((await post(handler, { type: 'message', text: '   ' })).status).toBe(400);
    expect((await post(handler, { type: 'decision', decision: 'approved' })).status).toBe(400);
    expect(
      (await post(handler, { type: 'decision', token: 'x', decision: 'peut-être' })).status,
    ).toBe(400);
    expect(open).not.toHaveBeenCalled();
  });

  it('renvoie une ligne d’erreur générique (sans détail interne) si la session échoue', async () => {
    const handler = createChatHandler(async () => {
      throw new Error('secret interne sk-ant-xxx');
    }, options());
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const out = await lines(await post(handler, { type: 'message', text: 'Salut' }));
    spy.mockRestore();
    expect(out).toEqual([{ type: 'error', message: "L'agent a rencontré une erreur." }]);
  });

  it('renvoie 500 sans détail si le secret est absent', async () => {
    const handler = createChatHandler(
      vi.fn(),
      options({
        getSecret: () => {
          throw new Error('CHAT_STATE_SECRET manquant');
        },
      }),
    );
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await post(handler, { type: 'message', text: 'Salut' });
    spy.mockRestore();
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain('CHAT_STATE_SECRET');
  });
});

describe('POST /api/chat : origine', () => {
  it.each([
    ['sans en-tête Origin', null],
    ['origine étrangère', 'https://evil.example'],
    ['même hôte, autre port', 'http://localhost:9999'],
  ])('refuse (403) : %s, avant toute authentification', async (_n, origin) => {
    const authenticate = vi.fn();
    const open = vi.fn();
    const handler = createChatHandler(open, options({ authenticate }));
    const response = await post(handler, { type: 'message', text: 'Salut' }, { origin });
    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('FORBIDDEN_ORIGIN');
    expect(authenticate).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('accepte une origine listée (derrière un proxy)', async () => {
    const s = fakeSession([[{ type: 'text', text: 'Bonjour' }]]);
    const handler = createChatHandler(
      s.open,
      options({ allowedOrigins: ['https://chat.exemple'] }),
    );
    const response = await post(
      handler,
      { type: 'message', text: 'Salut' },
      { origin: 'https://chat.exemple' },
    );
    expect(response.status).toBe(200);
    await response.text();
  });
});

describe('POST /api/chat : authentification', () => {
  it('refuse (401) un visiteur non connecté, sans ouvrir de session', async () => {
    const open = vi.fn();
    const handler = createChatHandler(
      open,
      options({ authenticate: async () => ({ status: 'anonymous' }) }),
    );
    const response = await post(handler, { type: 'message', text: 'Salut' });
    expect(response.status).toBe(401);
    expect(await errorCode(response)).toBe('UNAUTHENTICATED');
    expect(open).not.toHaveBeenCalled();
  });

  it('répond 503 si l’API est injoignable (on ne laisse pas passer)', async () => {
    const open = vi.fn();
    const handler = createChatHandler(
      open,
      options({ authenticate: async () => ({ status: 'unavailable' }) }),
    );
    expect((await post(handler, { type: 'message', text: 'Salut' })).status).toBe(503);
    expect(open).not.toHaveBeenCalled();
  });

  it('ouvre la session au nom de l’utilisateur authentifié', async () => {
    const s = fakeSession([[{ type: 'text', text: 'Bonjour' }]]);
    const handler = createChatHandler(s.open, options());
    await (await post(handler, { type: 'message', text: 'Salut' })).text();
    expect(s.users).toEqual([BOB]);
  });
});

describe('POST /api/chat : limites de débit', () => {
  it('renvoie 429 avec Retry-After au-delà de la limite par minute', async () => {
    const s = fakeSession([]);
    const handler = createChatHandler(
      s.open,
      options({ perMinute: createLimiter({ max: 2, windowMs: 60_000 }) }),
    );
    for (let i = 0; i < 2; i++) await (await post(handler, { type: 'message', text: 'a' })).text();
    const third = await post(handler, { type: 'message', text: 'a' });
    expect(third.status).toBe(429);
    expect(Number(third.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(await errorCode(third)).toBe('RATE_LIMITED');
    expect(s.users).toHaveLength(2);
  });

  it('plafonne les messages par jour, par utilisateur', async () => {
    const s = fakeSession([]);
    let current = BOB;
    const handler = createChatHandler(
      s.open,
      options({
        authenticate: async () => ({ status: 'ok', user: current }),
        daily: createLimiter({ max: 1, windowMs: 86_400_000 }),
      }),
    );
    await (await post(handler, { type: 'message', text: 'un' })).text();
    expect((await post(handler, { type: 'message', text: 'deux' })).status).toBe(429);
    current = CHLOE; // un autre compte a son propre quota
    expect((await post(handler, { type: 'message', text: 'un' })).status).toBe(200);
  });
});

describe('POST /api/chat : confirmation et état signé', () => {
  async function paused(opts: Partial<ChatHandlerOptions> = {}) {
    const s = fakeSession([
      [{ type: 'tool_use', id: 'w1', name: 'create_booking', input: booking }],
      [{ type: 'text', text: 'Réservé.' }],
    ]);
    const handler = createChatHandler(s.open, options(opts));
    const first = await lines(await post(handler, { type: 'message', text: 'Réserve' }));
    return { s, handler, first, token: tokenOf(first.at(-1)) };
  }

  it('s’arrête sur la confirmation sans écrire, puis écrit seulement après approbation', async () => {
    const { s, handler, first, token } = await paused();
    expect(first.map((l) => l.type)).toEqual(['confirmation_required', 'outcome']);
    expect(first.at(-1)).toMatchObject({ status: 'confirmation_required' });
    expect(s.callTool).not.toHaveBeenCalled();
    expect(s.close).toHaveBeenCalledTimes(1);

    const second = await lines(
      await post(handler, { type: 'decision', token, decision: 'approved' }),
    );
    expect(s.callTool).toHaveBeenCalledWith('create_booking', booking);
    expect(second.map((l) => l.type)).toEqual(['tool_call', 'tool_result', 'text', 'outcome']);
  });

  it('un refus n’écrit rien', async () => {
    const { s, handler, token } = await paused();
    await lines(await post(handler, { type: 'decision', token, decision: 'rejected' }));
    expect(s.callTool).not.toHaveBeenCalled();
  });

  it('refuse de rejouer une même décision (409), sans second appel d’outil', async () => {
    const { s, handler, token } = await paused();
    await (await post(handler, { type: 'decision', token, decision: 'approved' })).text();
    const replay = await post(handler, { type: 'decision', token, decision: 'approved' });
    expect(replay.status).toBe(409);
    expect(await errorCode(replay)).toBe('ALREADY_DECIDED');
    expect(s.callTool).toHaveBeenCalledTimes(1);
  });

  it('refuse (403) un jeton altéré, d’un autre secret ou d’un autre utilisateur, sans écrire', async () => {
    const { s, token } = await paused();
    const open = vi.fn();
    const strict = createChatHandler(open, options());
    const state = { messages: [], iterations: 0 };
    const bad = [
      `${token}x`,
      `A${token}`,
      signState(state, BOB.id, 'b'.repeat(40)),
      signState(state, CHLOE.id, SECRET), // bon secret, mais émis pour Chloé
      'n-importe-quoi',
    ];
    for (const t of bad) {
      const response = await post(strict, { type: 'decision', token: t, decision: 'approved' });
      expect(response.status).toBe(403);
      expect(await errorCode(response)).toBe('INVALID_STATE');
    }
    expect(open).not.toHaveBeenCalled();
    expect(s.callTool).not.toHaveBeenCalled();
  });

  it('le jeton de Bob est inutilisable par Chloé', async () => {
    const { token } = await paused();
    const open = vi.fn();
    const handler = createChatHandler(
      open,
      options({ authenticate: async () => ({ status: 'ok', user: CHLOE }) }),
    );
    expect((await post(handler, { type: 'decision', token, decision: 'approved' })).status).toBe(
      403,
    );
    expect(open).not.toHaveBeenCalled();
  });

  it('refuse un jeton expiré', async () => {
    const { token } = await paused();
    const later = createChatHandler(
      vi.fn(),
      options({ now: () => new Date(Date.now() + 31 * 60 * 1000) }),
    );
    expect((await post(later, { type: 'decision', token, decision: 'approved' })).status).toBe(403);
  });

  it('refuse une décision sans action en attente, ou un message pendant une confirmation', async () => {
    const { handler, token } = await paused();
    expect((await post(handler, { type: 'message', token, text: 'Et ensuite ?' })).status).toBe(
      409,
    );
    const idle = signState({ messages: [], iterations: 0 }, BOB.id, SECRET);
    expect(
      (await post(handler, { type: 'decision', token: idle, decision: 'approved' })).status,
    ).toBe(409);
  });
});
