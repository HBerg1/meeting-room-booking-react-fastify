import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Même base de test que `api/` (créée automatiquement) : on réutilise son setup global.
    globalSetup: ['../api/test/global-setup.ts'],
    fileParallelism: false,
  },
});
