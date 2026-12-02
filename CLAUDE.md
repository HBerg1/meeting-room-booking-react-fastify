# meeting-room-booking-react-fastify

Réservation de salles de réunion. Règle centrale : deux réservations d'une même salle ne se chevauchent jamais (intervalles `[début, fin)`, UTC). Docs de référence dans `docs/` : `SPEC.md`, `PLAN.md`, `TASKS.md`, `DECISIONS.md`, `HANDOFF.md`, `openapi.yaml` (contrat d'API, source commune).

## Structure

- `api/` : Fastify + Drizzle + PostgreSQL + Zod (TypeScript, lancé par Node 26 sans transpileur, imports en `.ts`). `routes/` HTTP et validation, `services/` règles métier, `db/` accès aux données.
- `web/` : React + Vite + TypeScript, un dossier par fonctionnalité, `fetch` + hooks.
- `mcp/` : serveur MCP (TypeScript, Zod) : `list_rooms`, `check_availability`, `list_my_bookings` et, avec confirmation, `create_booking`, `update_booking`, `cancel_booking`, via les services de `api/`. `agent/` : boucle agent (API Anthropic + client MCP), confirmation humaine avant toute écriture. `chat/` : Next.js, page de chat (réservée aux utilisateurs connectés : session vérifiée auprès de l'API) qui montre les actions de l'agent.
- `e2e/` : Playwright. Racine : npm workspaces, `docker-compose.yml` (PostgreSQL 19).

## Commandes (depuis la racine)

- Installer et lancer : `npm run setup` (crée `.env` avec un secret aléatoire, installe, démarre PostgreSQL, migre, seed si base vide) puis `npm run dev` (API + web) ; remise à zéro de la base de dev : `npm run db:reset` (vide les tables) ; E2E : `npm run e2e:setup` une fois. À la main : `npm install` ; base : `docker compose up -d --wait` puis `npm run db:migrate -w @booking/api` et `npm run db:seed -w @booking/api` (le seed vide les tables)
- Qualité : `npm run lint` · `npm run format:check` (`npm run format` pour corriger) · `npm run typecheck`
- Tests (scripts, API, web) : `npm test` (PostgreSQL doit tourner ; base `<nom>_test` créée automatiquement) · Build : `npm run build`
- Chat IA : `npm run setup` ajoute `CHAT_STATE_SECRET` (aléatoire) et une ligne `ANTHROPIC_API_KEY=` à `.env` ; renseigner la clé, puis `npm run dev` et `npm run dev:chat` (port `CHAT_PORT`, défaut 3200), et se connecter d'abord à l'application web (même hôte `localhost`, le cookie de session est partagé). Optionnels : `ANTHROPIC_MODEL`, `API_URL`, `WEB_URL`, `CHAT_ALLOWED_ORIGINS`, `CHAT_RATE_LIMIT_PER_MINUTE`, `CHAT_DAILY_MESSAGE_LIMIT`. Les tests n'ont pas besoin de clé.
- Dev : `npm run dev -w @booking/api` (port `API_PORT`, défaut 3000) · `npm run dev -w @booking/web` (port `WEB_PORT`, défaut 5173)
- E2E : `npm run test:e2e` (démarre api et web lui-même, ports 3100/5273, base dédiée `<nom>_e2e` réinitialisée par le seed ; la base de dev n'est pas touchée) · captures du README : `npm run screenshots -w @booking/e2e`
- Production : voir `docs/DEPLOIEMENT.md` (`NODE_ENV=production`, `TRUST_PROXY`, `node api/dist/scripts/create-user.js` pour créer un compte, jamais le seed).
- Variables : copier `.env.example` vers `.env` et remplacer `JWT_SECRET` (`openssl rand -base64 48`) : l'API refuse de démarrer sans un vrai secret. Un port et une base par worktree.

## Conventions

- TypeScript `strict` ; pas de `any` sans commentaire expliquant pourquoi (règle ESLint désactivée sur la ligne).
- Entrées de l'API validées par un schéma Zod ; erreurs HTTP au format `{ "error": { code, message, details? } }` ; pas de logique métier dans les routes.
- React : composants fonctionnels et hooks ; pas de bibliothèque d'état sans décision écrite dans `DECISIONS.md` ; accessibilité de base (labels, rôles).
- Playwright : `getByRole` / `getByLabel`, jamais `waitForTimeout`, tests indépendants, base réinitialisée par seed, `trace: 'on-first-retry'`. Un test instable se corrige à la cause, pas avec un retry.
- Tests de la règle de non-chevauchement écrits avant les routes. Mots de passe hachés (argon2), secret JWT en variable d'environnement.

## Git

- Messages courts, à l'impératif, en français. Un commit par changement logique ; branches `feat/...`.
- Ne pas committer ni pousser sans demande de l'utilisateur, hors cadre de travail convenu. Dépôt privé tant que l'auteur n'a pas validé la publication.

## Interdits

- Aucun secret dans le dépôt (`.env` ignoré). Pas de données réelles dans les tests.
- Pas d'action destructrice (suppression, force push, `reset --hard`) ni de `sudo` sans accord. Ne pas toucher `~/.claude` ni les autres projets de `~/dev`.
- Chaque résultat annoncé (tests verts, CI verte) vient d'une commande réellement exécutée.

## Reprise de session

Lire `CLAUDE.md`, `docs/TASKS.md`, `docs/HANDOFF.md`, puis continuer. Mettre à jour `TASKS.md` après chaque tâche et `HANDOFF.md` à chaque fin d'étape.
