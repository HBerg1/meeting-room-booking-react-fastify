import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

/** Secret aléatoire de 48 octets en base64 (équivalent de `openssl rand -base64 48`). */
export function generateSecret() {
  return randomBytes(48).toString('base64');
}

const SECRET_LINE = /^JWT_SECRET=.*$/m;

function withSecret(content, secret) {
  return SECRET_LINE.test(content)
    ? content.replace(SECRET_LINE, () => `JWT_SECRET=${secret}`)
    : `${content.replace(/\n?$/, '\n')}JWT_SECRET=${secret}\n`;
}

/** Vrai si le fichier n'a pas de vrai secret : ligne absente, vide ou valeur d'exemple (`change-me…`). */
export function hasPlaceholderSecret(content) {
  const match = content.match(SECRET_LINE);
  if (!match) return true;
  const value = match[0].slice('JWT_SECRET='.length).trim();
  return value === '' || value.startsWith('change-me');
}

/**
 * Prépare `.env` : le crée depuis `.env.example` avec un secret aléatoire s'il n'existe pas,
 * remplace uniquement un secret vide ou d'exemple, ne touche jamais à un vrai secret.
 * Ne renvoie jamais la valeur du secret : seulement ce qui a été fait.
 * @returns {'created' | 'secret-replaced' | 'kept'}
 */
export function prepareEnv({ examplePath, envPath, secret = generateSecret() }) {
  if (!existsSync(envPath)) {
    writeFileSync(envPath, withSecret(readFileSync(examplePath, 'utf8'), secret), { mode: 0o600 });
    return 'created';
  }
  const current = readFileSync(envPath, 'utf8');
  if (hasPlaceholderSecret(current)) {
    writeFileSync(envPath, withSecret(current, secret), { mode: 0o600 });
    return 'secret-replaced';
  }
  return 'kept';
}

const CHAT_SECRET_LINE = /^CHAT_STATE_SECRET=(.*)$/m;

/**
 * Complète `.env` pour le chat IA : génère `CHAT_STATE_SECRET` s'il est absent, vide ou d'exemple,
 * et ajoute une ligne `ANTHROPIC_API_KEY=` vide si elle manque (la clé est à renseigner à la main).
 * Ne modifie jamais une valeur déjà renseignée et n'affiche aucun secret.
 * @returns {'added' | 'kept'}
 */
export function ensureChatEnv({ envPath, secret = generateSecret() }) {
  if (!existsSync(envPath)) return 'kept';
  const original = readFileSync(envPath, 'utf8');
  let content = original;
  const match = content.match(CHAT_SECRET_LINE);
  const current = match?.[1].trim() ?? '';
  if (current === '' || current.startsWith('change-me')) {
    content = match
      ? content.replace(CHAT_SECRET_LINE, () => `CHAT_STATE_SECRET=${secret}`)
      : `${content.replace(/\n?$/, '\n')}# Chat IA : signe l'état des conversations (>= 32 caractères)\nCHAT_STATE_SECRET=${secret}\n`;
  }
  if (!/^ANTHROPIC_API_KEY=/m.test(content)) {
    content = `${content.replace(/\n?$/, '\n')}# Chat IA : clé de l'API Anthropic (à renseigner)\nANTHROPIC_API_KEY=\n`;
  }
  if (content === original) return 'kept';
  writeFileSync(envPath, content, { mode: 0o600 });
  return 'added';
}
