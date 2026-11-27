import { parseArgs } from 'node:util';
import { createDb, requireDatabaseUrl } from '../db/client.ts';
import { AppError } from '../errors.ts';
import { createUser, MIN_PASSWORD_LENGTH, newUserSchema } from '../services/users.ts';

const USAGE = `Usage : printf '%s' "$MOT_DE_PASSE" | npm run user:create -w @booking/api -- --email a@b.c --name "Prénom Nom" [--role user|admin]
Le mot de passe se lit sur l'entrée standard (jamais en argument : il resterait dans l'historique du shell).
Il doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`;

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks)
    .toString('utf8')
    .replace(/\r?\n$/, '');
}

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    role: { type: 'string', default: 'user' },
  },
});

if (process.stdin.isTTY) {
  console.error(USAGE);
  process.exit(2);
}

const parsed = newUserSchema.safeParse({
  email: values.email,
  name: values.name,
  role: values.role,
  password: await readStdin(),
});
if (!parsed.success) {
  // On n'affiche jamais la valeur fautive (le mot de passe), seulement le nom des champs.
  console.error(
    `Données invalides : ${parsed.error.issues.map((i) => `${i.path.join('.')} (${i.message})`).join(', ')}`,
  );
  console.error(USAGE);
  process.exit(2);
}

const { db, pool } = createDb(requireDatabaseUrl());
try {
  const user = await createUser(db, parsed.data);
  console.log(`Compte créé : ${user.email} (${user.role}), id ${user.id}`);
} catch (error) {
  console.error(error instanceof AppError ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
