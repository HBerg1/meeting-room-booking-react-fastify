import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createDb } from './db/client.ts';

const config = loadConfig();
const { db, pool } = createDb(config.databaseUrl);

const app = buildApp(
  {
    db,
    jwtSecret: config.jwtSecret,
    secureCookies: config.secureCookies,
    loginRateLimitMax: config.loginRateLimitMax,
    accountRateLimitMax: config.accountRateLimitMax,
  },
  {
    logger: true,
    // Fastify ne type pas le nombre de proxys : on le convertit en fonction (confiance aux N premiers sauts).
    trustProxy:
      typeof config.trustProxy === 'number'
        ? (_address: string, hop: number) => hop < (config.trustProxy as number)
        : config.trustProxy,
  },
);
app.addHook('onClose', async () => {
  await pool.end();
});

try {
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
