#!/usr/bin/env node
// Lance l'API et le web ensemble : `npm run dev`. Ctrl+C arrête les deux ; si l'un des deux processus quitte, l'autre est arrêté.
// Attention : en mode `--watch`, une API qui échoue au démarrage (port pris, base absente) ne quitte pas : elle attend une
// modification de fichier. L'erreur reste affichée avec le préfixe [api] ; corrigez la cause ou faites Ctrl+C.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const services = [
  { name: 'api', color: '\x1b[36m', args: ['run', 'dev', '-w', '@booking/api'] },
  { name: 'web', color: '\x1b[35m', args: ['run', 'dev', '-w', '@booking/web'] },
];

const children = [];
let stopping = false;
let exitCode = 0;

function pipeWithPrefix(stream, target, service) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) target.write(`${service.color}[${service.name}]\x1b[0m ${line}\n`);
  });
  stream.on('end', () => {
    if (buffer) target.write(`${service.color}[${service.name}]\x1b[0m ${buffer}\n`);
  });
}

function stopAll(signal = 'SIGTERM') {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    // Chaque service tourne dans son propre groupe de processus : on arrête npm ET le serveur qu'il a lancé.
    try {
      process.kill(-child.pid, signal);
    } catch {
      // déjà arrêté
    }
  }
}

for (const service of services) {
  const child = spawn('npm', service.args, {
    cwd: root,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  pipeWithPrefix(child.stdout, process.stdout, service);
  pipeWithPrefix(child.stderr, process.stderr, service);
  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(
        `\n✖ ${service.name} s'est arrêté (${signal ?? `code ${code}`}) : arrêt de l'autre service.`,
      );
      exitCode = code || 1;
    }
    stopAll();
    if (children.every((c) => c.exitCode !== null || c.signalCode !== null)) process.exit(exitCode);
  });
}

process.on('SIGINT', () => stopAll('SIGINT'));
process.on('SIGTERM', () => stopAll('SIGTERM'));
