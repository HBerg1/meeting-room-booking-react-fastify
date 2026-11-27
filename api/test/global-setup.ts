import type { TestProject } from 'vitest/node';
import { ensureDatabase } from '../src/db/ensureDatabase.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    testDatabaseUrl: string;
  }
}

const DEFAULT_URL = 'postgres://booking:booking@localhost:5432/booking';

/** Crée (si besoin) une base `<nom>_test` séparée de la base de développement. */
export default async function setup(project: TestProject) {
  const url = new URL(process.env.DATABASE_URL ?? DEFAULT_URL);
  const baseName = url.pathname.slice(1);
  url.pathname = `/${baseName.endsWith('_test') ? baseName : `${baseName}_test`}`;
  await ensureDatabase(url.toString());
  project.provide('testDatabaseUrl', url.toString());
}
