import { describe, expect, it } from 'vitest';
import { loadConfig, parseTrustProxy } from './config.ts';

const valid = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(48),
};

describe('loadConfig', () => {
  it('lit une configuration valide avec les valeurs par défaut', () => {
    expect(loadConfig(valid)).toEqual({
      port: 3000,
      host: '127.0.0.1',
      databaseUrl: valid.DATABASE_URL,
      jwtSecret: valid.JWT_SECRET,
      secureCookies: false,
      loginRateLimitMax: 10,
      accountRateLimitMax: 10,
      trustProxy: false,
    });
  });

  it('active les cookies Secure en production et lit le port', () => {
    const config = loadConfig({ ...valid, NODE_ENV: 'production', API_PORT: '4100' });
    expect(config.secureCookies).toBe(true);
    expect(config.port).toBe(4100);
  });

  it('lit la limite de tentatives de connexion et refuse une valeur invalide', () => {
    expect(loadConfig({ ...valid, LOGIN_RATE_LIMIT_MAX: '50' }).loginRateLimitMax).toBe(50);
    for (const bad of ['0', '-1', 'abc', '2.5']) {
      expect(() => loadConfig({ ...valid, LOGIN_RATE_LIMIT_MAX: bad })).toThrow(
        'LOGIN_RATE_LIMIT_MAX',
      );
    }
  });

  it('lit la limite par compte et refuse une valeur invalide', () => {
    expect(loadConfig({ ...valid, LOGIN_ACCOUNT_RATE_LIMIT_MAX: '30' }).accountRateLimitMax).toBe(
      30,
    );
    expect(() => loadConfig({ ...valid, LOGIN_ACCOUNT_RATE_LIMIT_MAX: '0' })).toThrow(
      'LOGIN_ACCOUNT_RATE_LIMIT_MAX',
    );
  });

  it('refuse un JWT_SECRET absent', () => {
    expect(() => loadConfig({ DATABASE_URL: valid.DATABASE_URL })).toThrow('JWT_SECRET');
  });

  it.each([
    ['trop court', 'court'],
    ["valeur d'exemple de .env.example", 'change-me-with-a-long-random-string-0123456789'],
  ])('refuse un JWT_SECRET %s', (_name, secret) => {
    expect(() => loadConfig({ ...valid, JWT_SECRET: secret })).toThrow('JWT_SECRET');
  });

  it('refuse une DATABASE_URL absente', () => {
    expect(() => loadConfig({ JWT_SECRET: valid.JWT_SECRET })).toThrow('DATABASE_URL');
  });
});

describe('parseTrustProxy', () => {
  it.each([
    [undefined, false],
    ['', false],
    ['false', false],
    ['true', true],
    ['1', 1],
    ['2', 2],
    ['10.0.0.1', ['10.0.0.1']],
    ['10.0.0.0/8, 192.168.1.5', ['10.0.0.0/8', '192.168.1.5']],
  ])('interprète %j', (input, expected) => {
    expect(parseTrustProxy(input)).toEqual(expected);
  });

  it('refuse une liste avec un élément vide', () => {
    expect(() => parseTrustProxy('10.0.0.1,')).toThrow('TRUST_PROXY');
  });
});
