import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { e2eDatabaseUrl } from './env.ts';

/**
 * Prépare la base E2E dédiée (`<nom>_e2e`) : création si besoin, migrations, puis seed (comptes et salles de test).
 * Le seed vide les tables de CETTE base uniquement, jamais celle du développement.
 */
export default function globalSetup() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const env = { ...process.env, DATABASE_URL: e2eDatabaseUrl() };
  for (const script of ['db:create', 'db:migrate', 'db:seed']) {
    execFileSync('npm', ['run', script, '-w', '@booking/api'], {
      cwd: root,
      env,
      stdio: 'inherit',
    });
  }
}
