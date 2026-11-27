import { afterAll, describe, expect, it } from 'vitest';
import { buildTestApp } from '../test/app.ts';
import { openTestDb } from '../test/db.ts';

const client = await openTestDb();
afterAll(() => client.pool.end());

describe('GET /api/health', () => {
  it('répond 200 avec { status: "ok" }', async () => {
    const app = buildTestApp(client.db);
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    await app.close();
  });
});
