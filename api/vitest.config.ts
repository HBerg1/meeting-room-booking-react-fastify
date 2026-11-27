import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.ts'],
    // Les tests partagent une seule base de test : on les exécute fichier par fichier.
    fileParallelism: false,
  },
});
