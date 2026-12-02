#!/usr/bin/env node
// Prépare le projet en local en une commande : `npm run setup`. Peut être relancé sans risque.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ensureChatEnv, prepareEnv } from './lib/env.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const REQUIRED_NODE_MAJOR = 26;
let step = 0;
const TOTAL = 5;

function announce(message) {
  step += 1;
  console.log(`\n[${step}/${TOTAL}] ${message}`);
}

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.error || result.status !== 0) {
    fail(
      `La commande « ${[command, ...args].join(' ')} » a échoué${result.error ? ` (${result.error.message})` : ''}.`,
    );
  }
}

const major = Number(process.versions.node.split('.')[0]);
if (major < REQUIRED_NODE_MAJOR) {
  fail(
    `Node.js ${REQUIRED_NODE_MAJOR} ou plus est requis (version actuelle : ${process.versions.node}). Voir .nvmrc : « nvm install && nvm use ».`,
  );
}
if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
  fail(
    'Docker est introuvable ou arrêté : il fournit PostgreSQL. Démarrez Docker puis relancez « npm run setup ».',
  );
}

announce('Fichier .env');
const envStatus = prepareEnv({
  examplePath: fileURLToPath(new URL('../.env.example', import.meta.url)),
  envPath: fileURLToPath(new URL('../.env', import.meta.url)),
});
console.log(
  {
    created: '.env créé depuis .env.example avec un JWT_SECRET aléatoire (non affiché).',
    'secret-replaced':
      ".env conservé : seul le JWT_SECRET d'exemple ou vide a été remplacé par un secret aléatoire.",
    kept: '.env déjà prêt : conservé tel quel.',
  }[envStatus],
);
if (ensureChatEnv({ envPath: fileURLToPath(new URL('../.env', import.meta.url)) }) === 'added') {
  console.log(
    '.env complété pour le chat IA : CHAT_STATE_SECRET aléatoire ajouté (non affiché) ; renseignez ANTHROPIC_API_KEY pour l’utiliser.',
  );
}

announce('Dépendances (npm install)');
run('npm', ['install']);

announce('PostgreSQL (docker compose up)');
run('docker', ['compose', 'up', '-d', '--wait']);

announce('Migrations');
run('npm', ['run', 'db:migrate', '-w', '@booking/api']);

announce("Comptes et salles de test (seulement si la base n'a encore aucun compte)");
run('npm', ['run', 'db:seed', '-w', '@booking/api', '--', '--if-empty']);

console.log(`
✔ Prêt. Lancez l'application avec : npm run dev
  API  http://127.0.0.1:3000      Web  http://127.0.0.1:5173
  Comptes de test (mot de passe : mot-de-passe-de-test) : admin@example.test (admin), bob@example.test, chloe@example.test`);
