#!/usr/bin/env node
// Prépare les tests E2E : `npm run e2e:setup`. Télécharge Chromium puis vérifie qu'il démarre.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

console.log('[1/2] Téléchargement de Chromium (sans droits administrateur)');
const install = spawnSync('npx', ['playwright', 'install', 'chromium'], {
  cwd: root,
  stdio: 'inherit',
});
if (install.status !== 0) {
  console.error('\n✖ Le téléchargement de Chromium a échoué.');
  process.exit(1);
}

console.log('\n[2/2] Vérification : Chromium démarre-t-il ?');
const { chromium } = await import('@playwright/test');
try {
  const browser = await chromium.launch();
  await browser.close();
  console.log('\n✔ Chromium fonctionne : lancez les tests avec « npm run test:e2e ».');
} catch (error) {
  const message = String(error);
  if (
    message.includes('shared libraries') ||
    message.includes('Host system is missing dependencies')
  ) {
    console.error(`
✖ Chromium est installé mais il manque des bibliothèques système (Linux / WSL).
  Cette étape demande les droits administrateur : lancez-la vous-même, dans un terminal normal :

    sudo env "PATH=$PATH" npx playwright install-deps chromium

  (« env "PATH=$PATH" » évite que sudo utilise un autre Node que le vôtre.) Puis relancez « npm run e2e:setup ».`);
  } else {
    console.error(`\n✖ Chromium ne démarre pas : ${message.split('\n')[0]}`);
  }
  process.exit(1);
}
