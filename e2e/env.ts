import { fileURLToPath } from 'node:url';

const DEFAULT_DATABASE_URL = 'postgres://booking:booking@localhost:5432/booking';

/** Charge ../.env sans écraser les variables déjà définies (comme `--env-file` côté API). */
function loadDotEnv(): void {
  try {
    process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
  } catch {
    // Pas de .env (CI) : les variables viennent de l'environnement.
  }
}

/** Base dédiée aux tests E2E (`<nom>_e2e`) : le seed ne touche jamais la base de développement. */
export function e2eDatabaseUrl(): string {
  loadDotEnv();
  const url = new URL(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!name.endsWith('_e2e')) url.pathname = `/${name}_e2e`;
  return url.toString();
}

/** Ports distincts de ceux du développement (3000 / 5173) : on peut lancer les deux en même temps. */
export const e2ePorts = {
  api: process.env.E2E_API_PORT ?? '3100',
  web: process.env.E2E_WEB_PORT ?? '5273',
};
