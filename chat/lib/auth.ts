import { z } from 'zod';

export interface ChatUser {
  id: number;
  name: string;
}

export type AuthResult =
  { status: 'ok'; user: ChatUser } | { status: 'anonymous' } | { status: 'unavailable' };

const meSchema = z.object({ id: z.number().int().positive(), name: z.string() });

const SESSION_COOKIE = 'session'; // même nom que `SESSION_COOKIE` dans api/src/http/auth.ts

export function apiBaseUrl(env: Record<string, string | undefined> = process.env): string {
  return env.API_URL ?? `http://127.0.0.1:${env.API_PORT ?? '3000'}`;
}

/** Extrait la valeur du cookie de session d'un en-tête `Cookie`, sans toucher aux autres cookies. */
export function sessionFromCookieHeader(header: string | null): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === SESSION_COOKIE && value.length > 0) return value.join('=');
  }
  return undefined;
}

/**
 * Demande à l'API qui est connecté (`GET /api/auth/me`) en lui transmettant uniquement le cookie de
 * session. L'identité vient de l'API : le chat ne connaît pas le secret JWT et ne croit jamais un
 * identifiant envoyé par le navigateur ou par le modèle.
 */
export async function fetchSessionUser(
  session: string | undefined,
  fetchImpl: typeof fetch = fetch,
  baseUrl: string = apiBaseUrl(),
): Promise<AuthResult> {
  if (!session) return { status: 'anonymous' };
  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}/api/auth/me`, {
      headers: { cookie: `${SESSION_COOKIE}=${session}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return { status: 'unavailable' };
  }
  if (response.status === 401) return { status: 'anonymous' };
  if (!response.ok) return { status: 'unavailable' };
  const parsed = meSchema.safeParse(await response.json().catch(() => undefined));
  return parsed.success ? { status: 'ok', user: parsed.data } : { status: 'unavailable' };
}
