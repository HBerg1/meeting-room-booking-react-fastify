import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { openTestDb } from '../../api/test/db.ts';
import { seed } from '@booking/api/db/seed.ts';
import { resolveUserId } from '../src/config.ts';
import { createServer } from '../src/server.ts';
import {
  checkAvailabilityTool,
  createBookingTool,
  listRoomsTool,
  type ToolContext,
  type ToolResult,
} from '../src/tools.ts';

const client = await openTestDb();
const { db } = client;
afterAll(() => client.pool.end());

const BOB = 2;
const now = new Date('2030-01-15T08:00:00Z');
const ctx: ToolContext = { db, userId: BOB, now: () => now };
const body = (r: ToolResult) => JSON.parse(r.content[0]!.text);
const slot = { startsAt: '2030-01-16T10:00:00Z', endsAt: '2030-01-16T11:00:00Z' };

beforeEach(() => seed(db));

describe('list_rooms', () => {
  it('renvoie les salles du seed', async () => {
    const result = await listRoomsTool(ctx, {});
    expect(result.isError).toBeUndefined();
    expect(body(result).map((r: { name: string }) => r.name)).toEqual(
      expect.arrayContaining(['Salle Atlas', 'Salle Borealis']),
    );
  });

  it('rejette un argument inattendu', async () => {
    const result = await listRoomsTool(ctx, { foo: 1 });
    expect(result.isError).toBe(true);
    expect(body(result).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('create_booking et check_availability', () => {
  const args = { roomId: 1, ...slot, title: 'Point' };

  it('crée une réservation au nom de l’utilisateur fixe, puis la salle n’est plus libre', async () => {
    const created = await createBookingTool(ctx, args);
    expect(created.isError).toBeUndefined();
    expect(body(created)).toMatchObject({
      roomId: 1,
      title: 'Point',
      startsAt: '2030-01-16T10:00:00.000Z',
    });

    const avail = await checkAvailabilityTool(ctx, slot);
    const ids = body(avail).availableRooms.map((r: { id: number }) => r.id);
    expect(ids).not.toContain(1);
    expect(ids).toContain(2);
  });

  it('un second essai sur le même créneau renvoie BOOKING_CONFLICT', async () => {
    await createBookingTool(ctx, args);
    const again = await createBookingTool(ctx, args);
    expect(again.isError).toBe(true);
    expect(body(again).error.code).toBe('BOOKING_CONFLICT');
  });

  it.each([
    ['date sans Z', { ...args, startsAt: '2030-01-16T10:00:00' }],
    ['date avec décalage', { ...args, startsAt: '2030-01-16T11:00:00+01:00' }],
    ['roomId négatif', { ...args, roomId: -1 }],
    ['titre vide', { ...args, title: '   ' }],
    ['titre trop long', { ...args, title: 'x'.repeat(101) }],
    ['champ en trop', { ...args, userId: 1 }],
  ])('rejette : %s', async (_name, bad) => {
    const result = await createBookingTool(ctx, bad);
    expect(result.isError).toBe(true);
    expect(body(result).error.code).toBe('VALIDATION_ERROR');
  });

  it('applique les règles métier (grille de 15 min, passé)', async () => {
    const offGrid = await createBookingTool(ctx, { ...args, startsAt: '2030-01-16T10:07:00Z' });
    expect(body(offGrid).error.code).toBe('VALIDATION_ERROR');
    const past = await createBookingTool(ctx, {
      ...args,
      startsAt: '2030-01-14T10:00:00Z',
      endsAt: '2030-01-14T11:00:00Z',
    });
    expect(body(past).error.code).toBe('BOOKING_IN_PAST');
  });

  it('check_availability filtre par capacité et rejette une fenêtre inversée', async () => {
    const big = await checkAvailabilityTool(ctx, { ...slot, minCapacity: 500 });
    expect(body(big).availableRooms).toEqual([]);
    const inverted = await checkAvailabilityTool(ctx, {
      startsAt: slot.endsAt,
      endsAt: slot.startsAt,
    });
    expect(body(inverted).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('resolveUserId', () => {
  it('résout l’email du seed', async () => {
    expect(await resolveUserId(db, 'bob@example.test')).toBe(BOB);
  });
  it('échoue si l’email est absent ou inconnu', async () => {
    await expect(resolveUserId(db, undefined)).rejects.toThrow('MCP_USER_EMAIL');
    await expect(resolveUserId(db, 'inconnu@example.test')).rejects.toThrow('Aucun utilisateur');
  });
});

describe('serveur MCP de bout en bout (transport mémoire)', () => {
  it('expose les 3 outils avec leurs annotations et exécute create_booking', async () => {
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    await createServer(ctx).connect(serverT);
    const mcp = new Client({ name: 'test', version: '0.0.0' });
    await mcp.connect(clientT);

    const { tools } = await mcp.listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(Object.keys(byName).sort()).toEqual([
      'check_availability',
      'create_booking',
      'list_rooms',
    ]);
    expect(byName.list_rooms!.annotations?.readOnlyHint).toBe(true);
    expect(byName.create_booking!.annotations?.readOnlyHint).toBe(false);

    const res = await mcp.callTool({
      name: 'create_booking',
      arguments: { roomId: 2, ...slot, title: 'E2E' },
    });
    expect(res.isError).toBeFalsy();
    await mcp.close();
  });
});
