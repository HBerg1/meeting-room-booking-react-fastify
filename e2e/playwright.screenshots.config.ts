import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

// Génère les captures d'écran du README (`npm run screenshots -w @booking/e2e`), hors de la suite de tests.
export default defineConfig({
  ...base,
  testDir: './screenshots',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: { ...base.use, viewport: { width: 1000, height: 640 } },
});
