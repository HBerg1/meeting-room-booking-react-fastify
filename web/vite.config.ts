import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// Fuseau fixe pour des tests de dates reproductibles (hérité par les workers de test).
process.env.TZ = 'Europe/Paris';

export default defineConfig(({ mode }) => {
  // Les ports viennent de ../.env ou de l'environnement (un port par worktree).
  const env = { ...loadEnv(mode, '..', ''), ...process.env };
  const apiPort = env.API_PORT ?? '3000';
  const webPort = Number(env.WEB_PORT ?? 5173);

  return {
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      port: webPort,
      strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${apiPort}` },
    },
    test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'] },
  };
});
