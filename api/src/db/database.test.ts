import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openTestDb } from '../../test/db.ts';
import { verifyPassword } from '../auth/password.ts';
import { seed, seedIfEmpty, SEED_ROOMS, SEED_USERS, TEST_PASSWORD } from './seed.ts';
import { bookings, rooms, users } from './schema.ts';

const client = await openTestDb();
const { db } = client;

afterAll(() => client.pool.end());

/** Code d'erreur PostgreSQL : Drizzle enveloppe l'erreur de `pg` dans `cause`. */
async function pgErrorOf(
  promise: Promise<unknown>,
): Promise<{ code?: string; constraint?: string }> {
  try {
    await promise;
  } catch (error) {
    const cause = (error as { cause?: { code?: string; constraint?: string } }).cause;
    return cause ?? {};
  }
  return {};
}

const at = (hhmm: string) => new Date(`2030-01-15T${hhmm}:00Z`);

describe('seed', () => {
  beforeEach(() => seed(db));

  it('crée les comptes et les salles de test', async () => {
    const allUsers = await db.select().from(users).orderBy(users.id);
    expect(allUsers.map((u) => [u.email, u.role])).toEqual(
      SEED_USERS.map((u) => [u.email, u.role]),
    );
    const allRooms = await db.select().from(rooms).orderBy(rooms.id);
    expect(allRooms.map((r) => [r.name, r.capacity])).toEqual(
      SEED_ROOMS.map((r) => [r.name, r.capacity]),
    );
  });

  it('stocke des mots de passe hachés en argon2id, jamais en clair', async () => {
    const [admin] = await db.select().from(users).where(eq(users.email, 'admin@example.test'));
    expect(admin?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(admin?.passwordHash).not.toContain(TEST_PASSWORD);
    expect(await verifyPassword(admin!.passwordHash, TEST_PASSWORD)).toBe(true);
    expect(await verifyPassword(admin!.passwordHash, 'mauvais')).toBe(false);
  });

  it('peut être rejoué sans doublon et efface les réservations', async () => {
    await db
      .insert(bookings)
      .values({ roomId: 1, userId: 2, title: 'Point', startsAt: at('09:00'), endsAt: at('10:00') });
    await seed(db);
    const [{ count }] = (await db.execute(sql`SELECT count(*)::int AS count FROM users`)).rows as [
      { count: number },
    ];
    expect(count).toBe(SEED_USERS.length);
    expect(await db.select().from(bookings)).toHaveLength(0);
  });

  it("refuse de s'exécuter en production", async () => {
    vi.stubEnv('NODE_ENV', 'production');
    await expect(seed(db)).rejects.toThrow('production');
    vi.unstubAllEnvs();
  });
});

describe('seedIfEmpty', () => {
  it('applique le seed sur une base vide', async () => {
    await db.execute(sql`TRUNCATE TABLE bookings, rooms, users RESTART IDENTITY CASCADE`);
    expect(await seedIfEmpty(db)).toBe(true);
    expect(await db.select().from(users)).toHaveLength(SEED_USERS.length);
    expect(await db.select().from(rooms)).toHaveLength(SEED_ROOMS.length);
  });

  it('ne modifie rien quand la base contient déjà des comptes (aucune donnée perdue)', async () => {
    await seed(db);
    await db.insert(bookings).values({
      roomId: 1,
      userId: 2,
      title: 'À garder',
      startsAt: at('09:00'),
      endsAt: at('10:00'),
    });
    await db.insert(rooms).values({ name: 'Salle ajoutée', capacity: 3 });

    expect(await seedIfEmpty(db)).toBe(false);

    expect(await db.select().from(bookings)).toHaveLength(1);
    expect((await db.select().from(rooms)).map((r) => r.name)).toContain('Salle ajoutée');
  });
});

describe('contrainte de non-chevauchement (PostgreSQL)', () => {
  beforeEach(() => seed(db));

  const book = (roomId: number, from: string, to: string) =>
    db
      .insert(bookings)
      .values({ roomId, userId: 2, title: 'Réunion', startsAt: at(from), endsAt: at(to) });

  it('accepte des réservations qui se touchent (fin = début)', async () => {
    await book(1, '09:00', '10:00');
    await expect(book(1, '10:00', '11:00')).resolves.toBeDefined();
    await expect(book(1, '08:00', '09:00')).resolves.toBeDefined();
  });

  it('accepte le même créneau dans une autre salle', async () => {
    await book(1, '09:00', '10:00');
    await expect(book(2, '09:00', '10:00')).resolves.toBeDefined();
  });

  it.each([
    ['chevauchement partiel', '09:30', '10:30'],
    ['réservation incluse', '09:15', '09:45'],
    ['réservation englobante', '08:00', '11:00'],
    ['créneau identique', '09:00', '10:00'],
  ])('refuse : %s (23P01)', async (_name, from, to) => {
    await book(1, '09:00', '10:00');
    const error = await pgErrorOf(book(1, from, to));
    expect(error).toMatchObject({ code: '23P01', constraint: 'bookings_no_overlap' });
  });

  it('une seule de deux insertions simultanées du même créneau réussit', async () => {
    const results = await Promise.allSettled([
      book(1, '14:00', '15:00'),
      book(1, '14:00', '15:00'),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('refuse une fin antérieure ou égale au début (contrainte CHECK)', async () => {
    const error = await pgErrorOf(book(1, '10:00', '10:00'));
    expect(error).toMatchObject({ code: '23514', constraint: 'bookings_valid_range' });
  });
});
