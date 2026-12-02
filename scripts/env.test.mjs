import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ensureChatEnv, generateSecret, hasPlaceholderSecret, prepareEnv } from './lib/env.mjs';

const EXAMPLE = `# commentaire\nAPI_PORT=3000\nJWT_SECRET=change-me-with-a-long-random-string\nWEB_PORT=5173\n`;
let dir;
let examplePath;
let envPath;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'booking-env-'));
  examplePath = join(dir, '.env.example');
  envPath = join(dir, '.env');
  writeFileSync(examplePath, EXAMPLE);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const secretOf = (content) => content.match(/^JWT_SECRET=(.*)$/m)?.[1];

describe('prepareEnv', () => {
  it('crée .env depuis .env.example avec un secret aléatoire, sans toucher aux autres lignes', () => {
    assert.equal(prepareEnv({ examplePath, envPath }), 'created');
    const content = readFileSync(envPath, 'utf8');
    assert.ok(content.includes('API_PORT=3000\n'));
    assert.ok(content.includes('WEB_PORT=5173\n'));
    assert.ok(content.startsWith('# commentaire\n'));
    const secret = secretOf(content);
    assert.ok(secret && secret.length >= 48 && !secret.startsWith('change-me'));
  });

  it('protège le fichier (lecture réservée au propriétaire)', () => {
    prepareEnv({ examplePath, envPath });
    assert.equal(statSync(envPath).mode & 0o077, 0);
  });

  it('génère un secret différent à chaque fois', () => {
    assert.notEqual(generateSecret(), generateSecret());
  });

  it('ne modifie jamais un .env qui a déjà un vrai secret', () => {
    const original = `JWT_SECRET=${'x'.repeat(40)}\nAPI_PORT=4000\n`;
    writeFileSync(envPath, original);
    assert.equal(prepareEnv({ examplePath, envPath }), 'kept');
    assert.equal(readFileSync(envPath, 'utf8'), original);
  });

  it("remplace un secret d'exemple ou vide, et garde le reste du fichier", () => {
    for (const placeholder of ['change-me-with-a-long-random-string', '']) {
      writeFileSync(envPath, `API_PORT=4000\nJWT_SECRET=${placeholder}\nWEB_PORT=1\n`);
      assert.equal(
        prepareEnv({ examplePath, envPath, secret: 'NOUVEAU-SECRET-' + 'y'.repeat(40) }),
        'secret-replaced',
      );
      const content = readFileSync(envPath, 'utf8');
      assert.ok(content.includes('API_PORT=4000\n') && content.includes('WEB_PORT=1\n'));
      assert.equal(secretOf(content), 'NOUVEAU-SECRET-' + 'y'.repeat(40));
    }
  });

  it('ajoute la ligne JWT_SECRET si elle manque', () => {
    writeFileSync(envPath, 'API_PORT=4000');
    assert.equal(prepareEnv({ examplePath, envPath, secret: 'Z'.repeat(48) }), 'secret-replaced');
    assert.equal(readFileSync(envPath, 'utf8'), `API_PORT=4000\nJWT_SECRET=${'Z'.repeat(48)}\n`);
  });

  it('ne renvoie jamais la valeur du secret', () => {
    const result = prepareEnv({
      examplePath,
      envPath,
      secret: 'SECRET-A-NE-PAS-AFFICHER-' + 'q'.repeat(30),
    });
    assert.ok(!String(result).includes('SECRET'));
  });
});

describe('hasPlaceholderSecret', () => {
  for (const [label, content, expected] of [
    ['ligne absente', 'API_PORT=3000\n', true],
    ['valeur vide', 'JWT_SECRET=\n', true],
    ["valeur d'exemple", 'JWT_SECRET=change-me-xyz\n', true],
    ['vrai secret', `JWT_SECRET=${'a'.repeat(40)}\n`, false],
  ]) {
    it(label, () => assert.equal(hasPlaceholderSecret(content), expected));
  }
});

describe('ensureChatEnv', () => {
  const chatSecretOf = (content) => content.match(/^CHAT_STATE_SECRET=(.*)$/m)?.[1];

  it('ajoute un CHAT_STATE_SECRET aléatoire et une ligne ANTHROPIC_API_KEY vide, sans toucher au reste', () => {
    writeFileSync(envPath, 'API_PORT=4000\nJWT_SECRET=abc\n');
    assert.equal(ensureChatEnv({ envPath, secret: 'S'.repeat(48) }), 'added');
    const content = readFileSync(envPath, 'utf8');
    assert.ok(content.startsWith('API_PORT=4000\nJWT_SECRET=abc\n'));
    assert.equal(chatSecretOf(content), 'S'.repeat(48));
    assert.match(content, /^ANTHROPIC_API_KEY=$/m);
  });

  it('est rejouable : un deuxième appel ne change rien', () => {
    writeFileSync(envPath, 'JWT_SECRET=abc\n');
    ensureChatEnv({ envPath });
    const once = readFileSync(envPath, 'utf8');
    assert.equal(ensureChatEnv({ envPath }), 'kept');
    assert.equal(readFileSync(envPath, 'utf8'), once);
  });

  it('ne remplace jamais un secret ni une clé déjà renseignés', () => {
    const original = `CHAT_STATE_SECRET=${'k'.repeat(40)}\nANTHROPIC_API_KEY=sk-ant-ma-cle\n`;
    writeFileSync(envPath, original);
    assert.equal(ensureChatEnv({ envPath }), 'kept');
    assert.equal(readFileSync(envPath, 'utf8'), original);
  });

  it("remplace un secret vide ou d'exemple", () => {
    for (const placeholder of ['', 'change-me-xyz']) {
      writeFileSync(envPath, `CHAT_STATE_SECRET=${placeholder}\nANTHROPIC_API_KEY=\n`);
      assert.equal(ensureChatEnv({ envPath, secret: 'N'.repeat(48) }), 'added');
      assert.equal(chatSecretOf(readFileSync(envPath, 'utf8')), 'N'.repeat(48));
    }
  });

  it("ne crée pas de .env et n'affiche pas le secret", () => {
    assert.equal(ensureChatEnv({ envPath }), 'kept');
    writeFileSync(envPath, '');
    assert.ok(
      !String(ensureChatEnv({ envPath, secret: 'SECRET-' + 'z'.repeat(40) })).includes('SECRET'),
    );
  });
});
