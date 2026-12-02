import { defineConfig } from 'vitest/config';

// Fuseau fixe pour des tests de dates reproductibles.
process.env.TZ = 'Europe/Paris';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['./test/setup.ts'],
  },
});
