import { fetchSessionUser, sessionFromCookieHeader } from '../../../lib/auth.ts';
import { createChatHandler } from '../../../lib/chatHandler.ts';
import { allowedOriginsFromEnv } from '../../../lib/origin.ts';
import { createLimiter, createOnce } from '../../../lib/rateLimit.ts';
import { openLiveSession } from '../../../lib/session.ts';
import { TOKEN_TTL_MS, requireStateSecret } from '../../../lib/stateToken.ts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const number = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export const POST = createChatHandler(openLiveSession, {
  getSecret: () => requireStateSecret(process.env.CHAT_STATE_SECRET),
  authenticate: (request) =>
    fetchSessionUser(sessionFromCookieHeader(request.headers.get('cookie'))),
  perMinute: createLimiter({
    max: number(process.env.CHAT_RATE_LIMIT_PER_MINUTE, 10),
    windowMs: 60_000,
  }),
  daily: createLimiter({
    max: number(process.env.CHAT_DAILY_MESSAGE_LIMIT, 100),
    windowMs: 24 * 60 * 60 * 1000,
  }),
  consumeOnce: createOnce(TOKEN_TTL_MS).consume,
  allowedOrigins: allowedOriginsFromEnv(),
});
