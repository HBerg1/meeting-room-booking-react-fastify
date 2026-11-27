import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Db } from './db/client.ts';
import { AppError } from './errors.ts';
import { registerErrorHandling } from './http/errorHandler.ts';
import { SESSION_COOKIE } from './http/auth.ts';
import './http/types.ts';
import { authRoutes } from './routes/auth.ts';
import { bookingRoutes } from './routes/bookings.ts';
import { roomRoutes } from './routes/rooms.ts';

export interface AppDeps {
  db: Db;
  jwtSecret: string;
  /** Cookie `Secure` : à activer en production (HTTPS). */
  secureCookies?: boolean;
  /** Horloge injectable (tests). Par défaut : l'heure réelle. */
  now?: () => Date;
  /** Tentatives de connexion par minute et par IP (défaut : 10). */
  loginRateLimitMax?: number;
  /** Tentatives de connexion par quart d'heure et par compte (défaut : 10). */
  accountRateLimitMax?: number;
}

export function buildApp(deps: AppDeps, options: FastifyServerOptions = {}) {
  const app = Fastify(options);
  const now = deps.now ?? (() => new Date());

  app.decorate('db', deps.db);
  app.decorateRequest('currentUser', null);
  registerErrorHandling(app);

  app.register(cookie);
  // Limitation de débit déclarée route par route (`config.rateLimit`), pas globale.
  app.register(rateLimit, {
    global: false,
    errorResponseBuilder: (_request, context) =>
      new AppError('RATE_LIMITED', 'Trop de tentatives de connexion. Réessayez dans un instant.', {
        retryAfterSeconds: Math.ceil(context.ttl / 1000),
      }),
  });
  app.register(jwt, {
    secret: deps.jwtSecret,
    cookie: { cookieName: SESSION_COOKIE, signed: false },
  });

  app.register(
    async (api) => {
      api.get('/health', async () => ({ status: 'ok' as const }));
      api.register(authRoutes, {
        prefix: '/auth',
        secureCookies: deps.secureCookies ?? false,
        loginRateLimitMax: deps.loginRateLimitMax ?? 10,
        accountRateLimitMax: deps.accountRateLimitMax ?? 10,
      });
      api.register(roomRoutes, { prefix: '/rooms', now });
      api.register(bookingRoutes, { prefix: '/bookings', now });
    },
    { prefix: '/api' },
  );

  return app;
}
