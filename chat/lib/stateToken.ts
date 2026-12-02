import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AgentState } from '@booking/agent/agent.ts';
import { agentStateSchema } from './protocol.ts';

/** Durée de validité d'un jeton : au-delà, la confirmation doit être redemandée. */
export const TOKEN_TTL_MS = 30 * 60 * 1000;
export const MIN_SECRET_LENGTH = 32;

/** Lit le secret de signature ; échoue explicitement s'il manque ou s'il est trop court. */
export function requireStateSecret(value: string | undefined): string {
  if (!value || value.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `CHAT_STATE_SECRET doit contenir au moins ${MIN_SECRET_LENGTH} caractères (openssl rand -base64 48)`,
    );
  }
  return value;
}

const mac = (payload: string, secret: string) =>
  createHmac('sha256', secret).update(payload).digest('base64url');

/** Jeton opaque `payload.signature` : le navigateur le transporte sans pouvoir le modifier. */
export function signState(
  state: AgentState,
  userId: number,
  secret: string,
  now: Date = new Date(),
): string {
  const payload = Buffer.from(JSON.stringify({ state, uid: userId, iat: now.getTime() })).toString(
    'base64url',
  );
  return `${payload}.${mac(payload, secret)}`;
}

/**
 * Renvoie l'état si la signature, la date, la forme et l'utilisateur sont valides ; sinon `undefined`.
 * Un jeton émis pour un autre compte est refusé.
 */
export function verifyState(
  token: string,
  userId: number,
  secret: string,
  now: Date = new Date(),
): AgentState | undefined {
  const [payload, signature, ...rest] = token.split('.');
  if (!payload || !signature || rest.length > 0) return undefined;
  const expected = Buffer.from(mac(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return undefined;
  try {
    const { state, iat, uid } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      state: unknown;
      iat: unknown;
      uid: unknown;
    };
    if (uid !== userId) return undefined;
    if (
      typeof iat !== 'number' ||
      now.getTime() - iat > TOKEN_TTL_MS ||
      iat > now.getTime() + 60_000
    ) {
      return undefined;
    }
    const parsed = agentStateSchema.safeParse(state);
    return parsed.success ? (parsed.data as AgentState) : undefined;
  } catch {
    return undefined;
  }
}
