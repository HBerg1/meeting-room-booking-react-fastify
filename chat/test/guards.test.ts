import { describe, expect, it, vi } from 'vitest';
import { fetchSessionUser, sessionFromCookieHeader } from '../lib/auth.ts';
import { allowedOriginsFromEnv, isAllowedOrigin } from '../lib/origin.ts';
import { createLimiter, createOnce } from '../lib/rateLimit.ts';
import { httpErrorText } from '../lib/useChat.ts';

describe('createLimiter', () => {
  it('refuse au-delà du maximum, par clé, puis repart à la fin de la fenêtre', () => {
    let t = 0;
    const limiter = createLimiter({ max: 2, windowMs: 1000, now: () => t });
    expect(limiter.hit(1).allowed).toBe(true);
    expect(limiter.hit(1).allowed).toBe(true);
    const refused = limiter.hit(1);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterSeconds).toBe(1);
    expect(limiter.hit(2).allowed).toBe(true);
    t = 1000;
    expect(limiter.hit(1).allowed).toBe(true);
  });
});

describe('createOnce', () => {
  it('n’accepte une valeur qu’une fois pendant sa durée de vie', () => {
    let t = 0;
    const once = createOnce(1000, () => t);
    expect(once.consume('a')).toBe(true);
    expect(once.consume('a')).toBe(false);
    expect(once.consume('b')).toBe(true);
    t = 1001;
    expect(once.consume('a')).toBe(true);
  });
});

describe('isAllowedOrigin', () => {
  const req = (origin?: string) =>
    new Request('http://localhost:3200/api/chat', {
      method: 'POST',
      headers: origin ? { origin } : {},
    });
  it('exige un Origin identique à celui du chat', () => {
    expect(isAllowedOrigin(req('http://localhost:3200'))).toBe(true);
    expect(isAllowedOrigin(req())).toBe(false);
    expect(isAllowedOrigin(req('http://localhost:5173'))).toBe(false);
    expect(isAllowedOrigin(req('null'))).toBe(false);
  });
  it('se fie à l’en-tête Host, pas à l’URL reconstruite par le serveur', () => {
    const behindServer = (origin: string, host: string) =>
      new Request('http://localhost:3201/api/chat', { method: 'POST', headers: { origin, host } });
    expect(isAllowedOrigin(behindServer('http://127.0.0.1:3201', '127.0.0.1:3201'))).toBe(true);
    expect(isAllowedOrigin(behindServer('https://evil.example', '127.0.0.1:3201'))).toBe(false);
    expect(isAllowedOrigin(behindServer('http://localhost:3201', '127.0.0.1:3201'))).toBe(false);
  });
  it('accepte les origines supplémentaires de la configuration', () => {
    expect(isAllowedOrigin(req('https://chat.exemple'), ['https://chat.exemple'])).toBe(true);
    expect(
      allowedOriginsFromEnv({ CHAT_ALLOWED_ORIGINS: ' https://a.test , ,https://b.test' }),
    ).toEqual(['https://a.test', 'https://b.test']);
    expect(allowedOriginsFromEnv({})).toEqual([]);
  });
});

describe('sessionFromCookieHeader', () => {
  it('ne retient que le cookie de session', () => {
    expect(sessionFromCookieHeader('a=1; session=abc.def=; b=2')).toBe('abc.def=');
    expect(sessionFromCookieHeader('a=1')).toBeUndefined();
    expect(sessionFromCookieHeader(null)).toBeUndefined();
  });
});

describe('fetchSessionUser', () => {
  const reply = (status: number, body?: unknown) =>
    vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));

  it('renvoie l’utilisateur de l’API et ne transmet que le cookie de session', async () => {
    const fetchMock = reply(200, { id: 2, email: 'bob@example.test', name: 'Bob', role: 'user' });
    const result = await fetchSessionUser(
      'tok',
      fetchMock as unknown as typeof fetch,
      'http://api',
    );
    expect(result).toEqual({ status: 'ok', user: { id: 2, name: 'Bob' } });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api/api/auth/me',
      expect.objectContaining({ headers: { cookie: 'session=tok' } }),
    );
  });

  it('distingue anonyme (aucun cookie, 401) et indisponible (erreur réseau, 500, réponse invalide)', async () => {
    const f = (r: unknown) => r as typeof fetch;
    expect(await fetchSessionUser(undefined, f(vi.fn()), 'http://api')).toEqual({
      status: 'anonymous',
    });
    expect(await fetchSessionUser('t', f(reply(401)), 'http://api')).toEqual({
      status: 'anonymous',
    });
    expect(await fetchSessionUser('t', f(reply(500)), 'http://api')).toEqual({
      status: 'unavailable',
    });
    expect(await fetchSessionUser('t', f(reply(200, { id: 'x' })), 'http://api')).toEqual({
      status: 'unavailable',
    });
    expect(
      await fetchSessionUser('t', f(vi.fn().mockRejectedValue(new Error('down'))), 'http://api'),
    ).toEqual({ status: 'unavailable' });
  });
});

describe('httpErrorText', () => {
  it('explique les refus du serveur', () => {
    expect(httpErrorText(429, '12')).toContain('12 secondes');
    expect(httpErrorText(401, null)).toContain('reconnectez-vous');
    expect(httpErrorText(403, null)).toContain('expiré');
    expect(httpErrorText(500, null)).toBe('La requête a échoué.');
  });
});
