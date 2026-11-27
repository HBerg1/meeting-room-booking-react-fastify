import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb } from '../../test/db.ts';
import { verifyPassword } from '../auth/password.ts';
import { seed } from '../db/seed.ts';
import { AppError } from '../errors.ts';
import { authenticateUser } from './auth.ts';
import { createUser, newUserSchema } from './users.ts';

const client = await openTestDb();
const { db } = client;
afterAll(() => client.pool.end());
beforeEach(() => seed(db));

const valid = {
  email: 'Nouvelle@Example.test ',
  name: ' Nora Nouvelle ',
  role: 'admin',
  password: 'un-mot-de-passe-solide',
};

describe('createUser', () => {
  it('crée un compte avec un mot de passe haché en argon2id et un email normalisé', async () => {
    const created = await createUser(db, newUserSchema.parse(valid));
    expect(created).toEqual({
      id: expect.any(Number),
      email: 'nouvelle@example.test',
      name: 'Nora Nouvelle',
      role: 'admin',
    });
    expect(JSON.stringify(created)).not.toContain('argon2');

    const user = await authenticateUser(db, 'nouvelle@example.test', valid.password);
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(user.passwordHash, valid.password)).toBe(true);
    expect(user.passwordHash).not.toContain(valid.password);
  });

  it('refuse un email déjà utilisé (sans tenir compte de la casse)', async () => {
    const error = await createUser(
      db,
      newUserSchema.parse({ ...valid, email: 'BOB@example.test' }),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).message).toBe('Un compte existe déjà avec cet email.');
  });
});

describe('newUserSchema', () => {
  it.each([
    ['mot de passe trop court', { ...valid, password: 'court' }],
    ['email invalide', { ...valid, email: 'pas-un-email' }],
    ['rôle inconnu', { ...valid, role: 'superadmin' }],
    ['nom vide', { ...valid, name: '  ' }],
  ])('refuse : %s', (_name, input) => {
    expect(newUserSchema.safeParse(input).success).toBe(false);
  });
});
