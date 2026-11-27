import { defineConfig, devices } from '@playwright/test';
import { e2eDatabaseUrl, e2ePorts } from './env.ts';

// Fuseau des processus de test (hérité par les workers) : aligné sur `timezoneId` du navigateur.
process.env.TZ = 'Europe/Paris';

const isCI = Boolean(process.env.CI);
const apiUrl = `http://127.0.0.1:${e2ePorts.api}`;
const webUrl = `http://127.0.0.1:${e2ePorts.web}`;

export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  fullyParallel: true,
  forbidOnly: isCI,
  // Un seul retry en CI, uniquement pour produire une trace ; un test instable fait échouer la CI.
  retries: isCI ? 1 : 0,
  failOnFlakyTests: isCI,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: webUrl,
    trace: 'on-first-retry',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Serveurs dédiés aux tests (ports et base distincts du développement) : jamais réutilisés,
  // pour ne jamais tester par erreur une instance de développement.
  webServer: [
    {
      command: 'npm run dev -w @booking/api',
      url: `${apiUrl}/api/health`,
      reuseExistingServer: false,
      env: {
        API_PORT: e2ePorts.api,
        DATABASE_URL: e2eDatabaseUrl(),
        // Les tests ouvrent de nombreuses sessions depuis la même adresse.
        LOGIN_RATE_LIMIT_MAX: '1000',
        LOGIN_ACCOUNT_RATE_LIMIT_MAX: '1000',
      },
    },
    {
      command: 'npm run dev -w @booking/web',
      url: webUrl,
      reuseExistingServer: false,
      env: { API_PORT: e2ePorts.api, WEB_PORT: e2ePorts.web },
    },
  ],
});
