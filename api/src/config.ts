export interface Config {
  port: number;
  host: string;
  databaseUrl: string;
  jwtSecret: string;
  secureCookies: boolean;
  /** Tentatives de connexion autorisées par minute et par adresse IP. */
  loginRateLimitMax: number;
  /** Tentatives de connexion autorisées par quart d'heure et par compte (email), quelle que soit l'adresse IP. */
  accountRateLimitMax: number;
  /** Fastify `trustProxy` : faire confiance à `X-Forwarded-For` (à activer seulement derrière un proxy inverse). */
  trustProxy: boolean | number | string[];
}

const MIN_SECRET_LENGTH = 32;

/** `false` (défaut), `true`, un nombre de proxys de confiance, ou une liste d'adresses/CIDR séparées par des virgules. */
export function parseTrustProxy(value: string | undefined): boolean | number | string[] {
  const text = value?.trim();
  if (!text || text === 'false') return false;
  if (text === 'true') return true;
  if (/^\d+$/.test(text)) return Number(text);
  const list = text.split(',').map((item) => item.trim());
  if (list.some((item) => item === ''))
    throw new Error('TRUST_PROXY est invalide (liste vide ou virgule en trop)');
  return list;
}

function positiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1)
    throw new Error(`${name} doit être un entier positif`);
  return parsed;
}

/** Lit la configuration depuis l'environnement et refuse les valeurs dangereuses (secret absent, trop court, d'exemple). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL n'est pas défini (voir .env.example)");

  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) throw new Error("JWT_SECRET n'est pas défini (voir .env.example)");
  if (jwtSecret.length < MIN_SECRET_LENGTH || jwtSecret.startsWith('change-me')) {
    throw new Error(
      `JWT_SECRET doit être un secret aléatoire d'au moins ${MIN_SECRET_LENGTH} caractères (openssl rand -base64 48)`,
    );
  }

  return {
    port: Number(env.API_PORT ?? 3000),
    host: env.API_HOST ?? '127.0.0.1',
    databaseUrl,
    jwtSecret,
    secureCookies: env.NODE_ENV === 'production',
    loginRateLimitMax: positiveInteger(env.LOGIN_RATE_LIMIT_MAX, 10, 'LOGIN_RATE_LIMIT_MAX'),
    accountRateLimitMax: positiveInteger(
      env.LOGIN_ACCOUNT_RATE_LIMIT_MAX,
      10,
      'LOGIN_ACCOUNT_RATE_LIMIT_MAX',
    ),
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
  };
}
