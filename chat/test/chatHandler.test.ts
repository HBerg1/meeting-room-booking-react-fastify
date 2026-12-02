import { describe, expect, it, vi } from 'vitest';
import type { AssistantBlock, ToolHost } from '@booking/agent/agent.ts';
import { createChatHandler, type OpenSession } from '../lib/chatHandler.ts';
import type { StreamLine } from '../lib/protocol.ts';

const booking = {
  roomId: 1,
  startsAt: '2030-01-16T09:00:00Z',
  endsAt: '2030-01-16T10:00:00Z',
  title: 'Point',
};

function fakeSession(script: AssistantBlock[][]) {
  const callTool = vi.fn(async () => ({ text: '{"id":1}', isError: false }));
  const host: ToolHost = {
    listTools: async () => [{ name: 'create_booking', inputSchema: {} }],
    callTool,
  };
  const close = vi.fn(async () => undefined);
  const open: OpenSession = async () => ({
    deps: { llm: { complete: async () => script.shift() ?? [] }, host, system: 's' },
    close,
  });
  return { open, callTool, close };
}

const post = (handler: (r: Request) => Promise<Response>, body: unknown) =>
  handler(
    new Request('http://x/api/chat', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );

async function lines(response: Response): Promise<StreamLine[]> {
  return (await response.text())
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as StreamLine);
}

describe('POST /api/chat', () => {
  it('renvoie 400 sur un JSON invalide ou un corps hors schéma, sans ouvrir de session', async () => {
    const open = vi.fn();
    const handler = createChatHandler(open);
    expect((await post(handler, '{pas du json')).status).toBe(400);
    expect((await post(handler, { type: 'message', messages: [], text: '   ' })).status).toBe(400);
    expect(
      (await post(handler, { type: 'decision', state: {}, decision: 'approved' })).status,
    ).toBe(400);
    expect(
      (
        await post(handler, {
          type: 'decision',
          state: { messages: [], iterations: 0 },
          decision: 'peut-être',
        })
      ).status,
    ).toBe(400);
    expect(open).not.toHaveBeenCalled();
  });

  it('s’arrête sur la confirmation sans écrire, puis écrit seulement après approbation', async () => {
    const s = fakeSession([
      [{ type: 'tool_use', id: 'w1', name: 'create_booking', input: booking }],
      [{ type: 'text', text: 'Réservé.' }],
    ]);
    const handler = createChatHandler(s.open);

    const first = await lines(
      await post(handler, { type: 'message', messages: [], text: 'Réserve' }),
    );
    expect(first.map((l) => l.type)).toEqual(['confirmation_required', 'outcome']);
    expect(s.callTool).not.toHaveBeenCalled();
    const outcome = first.at(-1)!;
    if (outcome.type !== 'outcome') throw new Error('outcome attendu');
    expect(outcome.status).toBe('confirmation_required');
    expect(s.close).toHaveBeenCalledTimes(1);

    const second = await lines(
      await post(handler, { type: 'decision', state: outcome.state, decision: 'approved' }),
    );
    expect(s.callTool).toHaveBeenCalledWith('create_booking', booking);
    expect(second.map((l) => l.type)).toEqual(['tool_call', 'tool_result', 'text', 'outcome']);
  });

  it('un refus n’écrit rien', async () => {
    const s = fakeSession([
      [{ type: 'tool_use', id: 'w1', name: 'create_booking', input: booking }],
      [{ type: 'text', text: 'Ok, annulé.' }],
    ]);
    const handler = createChatHandler(s.open);
    const first = await lines(
      await post(handler, { type: 'message', messages: [], text: 'Réserve' }),
    );
    const outcome = first.at(-1)!;
    if (outcome.type !== 'outcome') throw new Error('outcome attendu');
    await lines(
      await post(handler, { type: 'decision', state: outcome.state, decision: 'rejected' }),
    );
    expect(s.callTool).not.toHaveBeenCalled();
  });

  it('renvoie une ligne d’erreur générique (sans détail interne) si la session échoue', async () => {
    const handler = createChatHandler(async () => {
      throw new Error('secret interne sk-ant-xxx');
    });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const out = await lines(await post(handler, { type: 'message', messages: [], text: 'Salut' }));
    spy.mockRestore();
    expect(out).toEqual([{ type: 'error', message: "L'agent a rencontré une erreur." }]);
  });
});
