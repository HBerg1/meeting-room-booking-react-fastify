import { describe, expect, it, vi } from 'vitest';
import {
  resume,
  start,
  systemPrompt,
  type AgentDeps,
  type AgentEvent,
  type AssistantBlock,
  type LlmClient,
  type ToolHost,
} from '../src/agent.ts';

const TOOLS = ['list_rooms', 'check_availability', 'create_booking'].map((name) => ({
  name,
  inputSchema: { type: 'object' },
}));
const goodBooking = {
  roomId: 1,
  startsAt: '2030-01-16T09:00:00Z',
  endsAt: '2030-01-16T10:00:00Z',
  title: 'Point',
};

function setup(
  script: AssistantBlock[][],
  hostResult = { text: '{"ok":true}', isError: false },
  extraTools: string[] = [],
) {
  const calls: Array<{ name: string; args: unknown }> = [];
  const host: ToolHost = {
    listTools: async () => [
      ...TOOLS,
      ...extraTools.map((name) => ({ name, inputSchema: { type: 'object' } })),
    ],
    callTool: async (name, args) => {
      calls.push({ name, args });
      return hostResult;
    },
  };
  const complete = vi.fn(async (_params: Parameters<LlmClient['complete']>[0]) => {
    const next = script.shift();
    if (!next) throw new Error('script épuisé');
    return next;
  });
  const events: AgentEvent[] = [];
  const deps: AgentDeps = {
    llm: { complete },
    host,
    system: 'test',
    emit: (e) => events.push(e),
  };
  return { deps, calls, events, complete };
}

const use = (id: string, name: string, input: unknown): AssistantBlock => ({
  type: 'tool_use',
  id,
  name,
  input,
});
const say = (text: string): AssistantBlock => ({ type: 'text', text });

describe('outils de lecture', () => {
  it('sont exécutés sans confirmation, puis la conversation se termine', async () => {
    const { deps, calls } = setup([[use('t1', 'list_rooms', {})], [say('Voici les salles.')]]);
    const out = await start(deps, [], 'Quelles salles ?');
    expect(out.status).toBe('done');
    expect(calls).toEqual([{ name: 'list_rooms', args: {} }]);
    expect(out.state.messages.map((m) => m.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
  });
});

describe('garde-fou : confirmation avant écriture', () => {
  it("n'exécute JAMAIS create_booking avant la confirmation", async () => {
    const { deps, calls, events } = setup([[use('w1', 'create_booking', goodBooking)]]);
    const out = await start(deps, [], 'Réserve');
    expect(out.status).toBe('confirmation_required');
    expect(calls).toEqual([]);
    expect(events.map((e) => e.type)).toEqual(['confirmation_required']);
    if (out.status === 'confirmation_required') {
      expect(out.pending).toMatchObject({ id: 'w1', name: 'create_booking', input: goodBooking });
    }
  });

  it('exécute après approbation, puis le modèle conclut', async () => {
    const { deps, calls } = setup([[use('w1', 'create_booking', goodBooking)], [say('Réservé.')]]);
    const paused = await start(deps, [], 'Réserve');
    const out = await resume(deps, paused.state, 'approved');
    expect(out.status).toBe('done');
    expect(calls).toEqual([{ name: 'create_booking', args: goodBooking }]);
  });

  it("n'exécute pas après refus et prévient le modèle", async () => {
    const { deps, calls, complete } = setup([
      [use('w1', 'create_booking', goodBooking)],
      [say("D'accord.")],
    ]);
    const paused = await start(deps, [], 'Réserve');
    const out = await resume(deps, paused.state, 'rejected');
    expect(out.status).toBe('done');
    expect(calls).toEqual([]);
    const lastCall = complete.mock.calls.at(-1)![0];
    expect(JSON.stringify(lastCall.messages.at(-2))).toContain('refusé');
  });

  it('rejette des arguments invalides sans demander de confirmation ni écrire', async () => {
    const bad = { ...goodBooking, startsAt: 'demain 10h' };
    const { deps, calls } = setup([[use('w1', 'create_booking', bad)], [say('Je corrige.')]]);
    const out = await start(deps, [], 'Réserve');
    expect(out.status).toBe('done');
    expect(calls).toEqual([]);
    expect(JSON.stringify(out.state.messages)).toContain('Arguments invalides');
  });

  it("revalide les arguments à la reprise : un état falsifié n'écrit rien", async () => {
    const { deps, calls } = setup([[use('w1', 'create_booking', goodBooking)], [say('Ok.')]]);
    const paused = await start(deps, [], 'Réserve');
    const forged = structuredClone(paused.state);
    (forged.turn!.toolUses[0] as { input: unknown }).input = {
      ...goodBooking,
      roomId: 'x',
      extra: 1,
    };
    await resume(deps, forged, 'approved');
    expect(calls).toEqual([]);
  });

  it('refuse de reprendre sans action en attente', async () => {
    const { deps } = setup([[say('Bonjour')]]);
    const done = await start(deps, [], 'Salut');
    await expect(resume(deps, done.state, 'approved')).rejects.toThrow('en attente');
  });

  it("exécute les lectures du même tour avant de s'arrêter sur l'écriture, et garde l'ordre", async () => {
    const { deps, calls } = setup([
      [use('r1', 'check_availability', {}), use('w1', 'create_booking', goodBooking)],
      [say('Fait.')],
    ]);
    const paused = await start(deps, [], 'Réserve');
    expect(calls.map((c) => c.name)).toEqual(['check_availability']);
    await resume(deps, paused.state, 'approved');
    expect(calls.map((c) => c.name)).toEqual(['check_availability', 'create_booking']);
  });

  it('ne peut pas être contourné par un outil inconnu', async () => {
    const { deps, calls } = setup([[use('x1', 'drop_tables', {})], [say('Impossible.')]]);
    const out = await start(deps, [], 'Hack');
    expect(out.status).toBe('done');
    expect(calls).toEqual([]);
    expect(JSON.stringify(out.state.messages)).toContain('Outil inconnu');
  });
});

describe('garde-fou : toutes les écritures', () => {
  it.each([
    ['update_booking', { bookingId: 3, ...booking_slot() }],
    ['cancel_booking', { bookingId: 3 }],
  ])('%s attend la confirmation et n’est jamais exécuté avant', async (name, input) => {
    const { deps, calls } = setup([[use('w1', name, input)], [say('Fait.')]], undefined, [name]);
    const paused = await start(deps, [], 'Go');
    expect(paused.status).toBe('confirmation_required');
    expect(calls).toEqual([]);
    await resume(deps, paused.state, 'approved');
    expect(calls).toEqual([{ name, args: input }]);
  });

  it('rejette une annulation aux arguments invalides sans confirmation', async () => {
    const { deps, calls } = setup(
      [[use('w1', 'cancel_booking', { bookingId: 'tout' })], [say('Oups.')]],
      undefined,
      ['cancel_booking'],
    );
    const out = await start(deps, [], 'Annule tout');
    expect(out.status).toBe('done');
    expect(calls).toEqual([]);
  });

  it('les outils de lecture ajoutés ne demandent pas de confirmation', async () => {
    const { deps, calls } = setup(
      [[use('r1', 'list_my_bookings', {})], [say('Voilà.')]],
      undefined,
      ['list_my_bookings'],
    );
    expect((await start(deps, [], 'Mes réservations ?')).status).toBe('done');
    expect(calls).toHaveLength(1);
  });
});

function booking_slot() {
  return { startsAt: '2030-01-16T09:00:00Z', endsAt: '2030-01-16T10:00:00Z', title: 'Point' };
}

describe('plafond d’itérations', () => {
  it('s’arrête après maxIterations appels au modèle', async () => {
    const script = Array.from({ length: 10 }, (_, i) => [use(`t${i}`, 'list_rooms', {})]);
    const { deps, complete } = setup(script);
    const out = await start({ ...deps, maxIterations: 3 }, [], 'Boucle');
    expect(out.status).toBe('max_iterations');
    expect(complete).toHaveBeenCalledTimes(3);
  });
});

describe('systemPrompt', () => {
  it('contient la date UTC et le fuseau de Paris', () => {
    const prompt = systemPrompt(new Date('2030-01-15T08:00:00Z'));
    expect(prompt).toContain('2030-01-15T08:00:00.000Z');
    expect(prompt).toContain('09:00');
    expect(prompt).toContain('à Paris');
    expect(systemPrompt(new Date(), 'Bob')).toContain('Bob');
  });
});
