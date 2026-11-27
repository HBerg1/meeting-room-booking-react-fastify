import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../errors.ts';
import { requireAuth, SESSION_COOKIE } from '../http/auth.ts';
import { parseWith } from '../http/validation.ts';
import { authenticateUser, toPublicUser } from '../services/auth.ts';

const SESSION_SECONDS = 8 * 60 * 60;

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});

export interface AuthRoutesOptions {
  secureCookies: boolean;
  /** Tentatives de connexion par minute et par adresse IP (freine les devinettes de mot de passe). */
  loginRateLimitMax: number;
  /** Tentatives de connexion par quart d'heure et par compte, toutes adresses confondues. */
  accountRateLimitMax: number;
}

const normalizeEmail = (value: unknown) =>
  String(value ?? '')
    .trim()
    .toLowerCase();

export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (app, options) => {
  // Deuxième barrière, par compte : des adresses multiples ne contournent pas la limite par IP.
  // Elle compte toutes les tentatives (réussies ou non) sur un email, même inexistant : aucune fuite sur les comptes.
  const accountLimit = app.createRateLimit({
    max: options.accountRateLimitMax,
    timeWindow: '15 minutes',
    keyGenerator: (request) =>
      `account:${normalizeEmail((request.body as { email?: unknown } | null)?.email)}`,
  });

  app.post(
    '/login',
    { config: { rateLimit: { max: options.loginRateLimitMax, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const { email, password } = parseWith(loginSchema, request.body);
      const account = await accountLimit(request);
      // Attention : le plugin renvoie `isAllowed: false` même sous la limite ; seul `isExceeded` fait foi.
      if (!account.isAllowed && account.isExceeded) {
        reply.header('retry-after', account.ttlInSeconds);
        throw new AppError(
          'RATE_LIMITED',
          'Trop de tentatives de connexion. Réessayez dans un instant.',
          {
            retryAfterSeconds: account.ttlInSeconds,
          },
        );
      }
      const user = await authenticateUser(app.db, email, password);
      const token = app.jwt.sign({ sub: String(user.id) }, { expiresIn: SESSION_SECONDS });
      reply.setCookie(SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: options.secureCookies,
        path: '/',
        maxAge: SESSION_SECONDS,
      });
      return toPublicUser(user);
    },
  );

  app.post('/logout', async (_request, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.status(204).send();
  });

  app.get('/me', { preHandler: [requireAuth] }, async (request) => request.currentUser);
};
