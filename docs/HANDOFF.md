# HANDOFF

## Où on en est

Projet terminé pour un usage local : étapes A à F faites, rapport final écrit (`docs/RAPPORT_FINAL.md`). CI verte sur `b0021a8`. Aucune tâche en cours.

## Prochaine tâche

Étape G (branche `feat/agent-mcp`) : MCP + agent + chat faits, authentifiés (D17) et testés ; **G5 reste à faire** : essai avec une vraie clé Anthropic. `npm run setup` ajoute `CHAT_STATE_SECRET` à `.env` ; renseigner `ANTHROPIC_API_KEY=`, se connecter à l'application web (http://localhost:5173), puis `npm run dev` et `npm run dev:chat`. `.env.example` n'a pas été modifié (accès refusé).

Aucune obligatoire : l'application est complète pour un usage local (décision du 26/11/2026 : pas de mise en ligne, donc validation sur serveur réel, certificat et systemd sont « sans objet »). Pistes facultatives : inscription en ligne depuis l'écran, mutations côté web (I-19), validation de l'e-mail et comptes de test dupliqués (I-21), format des champs date (I-15), nom de la salle dans le DTO (I-09). Relire `docs/ISSUES.md` (2 entrées ouvertes : I-19, I-21).

## Pièges / décisions

- Git local initialisé (main), user.name/email au niveau du dépôt.
- TS 6.0.3 car typescript-eslint 8.74 exige `typescript <6.1.0`. Compatibilité vérifiée (tsc, vitest, vite build, eslint, prettier).
- npm 11 bloque les scripts d'installation : approuver `argon2` (`npm install-scripts approve`).
- Docker 29.1.3 fonctionne ; image `postgres:19-alpine` déjà présente. Un port et une base par worktree.
- Contrainte d'exclusion PostgreSQL : vérifiée sur PG 19.0 via migration SQL custom (`drizzle-kit generate --custom`). Erreur `23P01` lue dans `error.cause.code`.
- Playwright sous WSL2 : Chromium téléchargé sans sudo (`npx playwright install chromium`), mais les bibliothèques système (26 paquets apt) exigent sudo. `sudo` utilise le Node 18 du système : lancer `sudo env "PATH=$PATH" npx playwright install-deps chromium` dans un vrai terminal (le mode `!` n'a pas de TTY pour le mot de passe). Fait le 26/11/2026 ; le test E2E « accueil » passe en headless (5 répétitions vertes).
- Tests d'API : base `booking_test` du docker-compose (D12).

- Prettier est exclu pour `docs/openapi.yaml` (il le rend illisible). `npm run format` formate le reste.
- API : `/api/health`, Fastify en TypeScript lancé directement par Node (type stripping, imports en `.ts`), build `tsc` vers `api/dist` (`rootDir: src`). Web : Vite proxifie `/api` vers `API_PORT`. Ports via `API_PORT`/`WEB_PORT` (un par worktree).
- `npm test` = api + web uniquement ; l'E2E se lance avec `npm run test:e2e`.
- `docker compose up -d --wait` : PostgreSQL 19.0 sain (vérifié). Le conteneur `meeting-room-booking-postgres-1` tourne encore ; `docker compose down` pour l'arrêter.
- Playwright : `retries: 1` en CI seulement pour produire la trace, `failOnFlakyTests` fait échouer la CI sur un test instable.
- ESLint : `no-explicit-any` en erreur ; pour un `any` justifié, désactiver la règle sur la ligne avec un commentaire expliquant pourquoi.

## Commandes utiles

`npm run setup` · `npm run dev` · `npm run db:reset` (vide les tables) · `npm run e2e:setup` · `npm run test:scripts`

`npm run lint` · `npm run format:check` · `npm run typecheck` · `npm test` · `npm run build` · `npm run dev -w @booking/api` · `npm run dev -w @booking/web` · `npm run test:e2e`

`npm view <paquet> version` · `docker compose up -d` · `gh auth status` · `tmux attach -t booking`

## CI

- `.github/workflows/ci.yml` : job `check` (lint, format, typecheck, tests, build) et job `e2e` (Playwright, artefact `playwright-report` si échec, 7 jours). Service postgres:19-alpine dans les deux.
- Piège rencontré : en CI, `localhost` se résout en IPv6, Vite n'écoutait pas sur 127.0.0.1 et Playwright a expiré (60 s). Corrigé avec `server.host: '127.0.0.1'` dans `web/vite.config.ts`. Cause trouvée par déduction, confirmée par le passage au vert.
- Actions utilisées : checkout v7, setup-node v7, upload-artifact v7. Node 26 via `.nvmrc`.

## Base de données (C1)

- Schéma Drizzle : `api/src/db/schema.ts` (users, rooms, bookings). Migrations dans `api/drizzle/` : `0000_init.sql` (générée) et `0001_booking_no_overlap.sql` (SQL à la main : `btree_gist` + contrainte d'exclusion). Ne pas regénérer à la place de ce fichier ; une nouvelle modification du schéma = `npm run db:generate -w @booking/api`.
- `npm run db:migrate -w @booking/api` puis `npm run db:seed -w @booking/api` (lit `../.env`, créé en local depuis `.env.example`). Le seed VIDE les tables puis insère 3 comptes (admin@example.test, bob@example.test, chloe@example.test, mot de passe de test `mot-de-passe-de-test`, hachage argon2id) et 3 salles ; refusé si `NODE_ENV=production`.
- Les tests API utilisent une base `<nom>_test` créée automatiquement (`api/test/global-setup.ts`) : PostgreSQL doit tourner (`docker compose up -d --wait`). Fichiers de test exécutés l'un après l'autre (base partagée).
- Erreur de contrainte : `error.cause.code` (`23P01` chevauchement, `23514` CHECK).
- argon2 : binaire précompilé, aucun script d'installation à approuver. drizzle-kit : idem (esbuild fonctionne sans son postinstall).

## Règle de non-chevauchement (C2)

- `api/src/services/overlap.ts` : `intervalsOverlap(a, b)` (`a.début < b.fin && b.début < a.fin`, comparaison par `getTime`) et `findConflict(candidat, existantes)` (même salle uniquement, exclut la réservation portant le même `id` lors d'une modification). Fonctions pures, sans accès base.
- 24 tests écrits AVANT le code (rouge constaté, puis vert). Test de mutation fait le 26/11/2026 : remplacer `<` par `<=`, retirer l'exclusion de soi ou retirer le filtre de salle fait échouer respectivement 4, 2 et 2 tests.
- La base reste le dernier rempart (contrainte `bookings_no_overlap`) : `findConflict` sert à produire un message clair, la contrainte gère les courses.

## Service de réservation (C3)

- `api/src/errors.ts` : `AppError(code, message, details?)`, statut HTTP déduit du code (voir `docs/openapi.yaml`). `api/src/db/errors.ts` : `pgErrorCode` (lit `error.cause.code`).
- `api/src/services/bookingValidation.ts` : `validateSlot` (dates valides, titre 1–100, fin > début, grille 15 min en UTC, durée ≤ 8 h, début non passé). `api/src/services/bookings.ts` : `createBooking(db, userId, input, now)` et `updateBooking(db, userId, bookingId, input, now)`. L'horloge `now` est injectée pour les tests.
- Deux garde-fous : pré-contrôle `findConflict` (message clair + `details.conflict`) puis conversion de `23P01` en `BOOKING_CONFLICT` (course). La requête SQL du pré-contrôle ramène un sur-ensemble (bornes fermées) ; `findConflict` décide.
- Piège : un test de « deux demandes simultanées » ne prouve PAS le chemin 23P01 (le pré-contrôle gagne la course). Le chemin est testé de façon déterministe avec une transaction non validée (`raceAgainstUncommitted` dans `bookings.test.ts`) ; vérifié par mutation (sans la conversion, 2 tests échouent).
- Reste pour C6 : annulation, listes (salle/jour, mes réservations), DTO avec `userName`, routes HTTP.

## Authentification (C4)

- `buildApp({ db, jwtSecret, secureCookies? }, fastifyOptions?)` : l'application reçoit ses dépendances (base, secret). `api/src/config.ts` (`loadConfig`) refuse un `JWT_SECRET` absent, < 32 caractères ou commençant par `change-me`. `server.ts` ferme le pool PostgreSQL à l'arrêt.
- Couches : `routes/auth.ts` (HTTP, Zod), `services/auth.ts` (`authenticateUser` : même erreur et même travail de hachage pour un email inconnu et un mauvais mot de passe), `http/auth.ts` (`requireAuth`, `requireRole(role)` à chaîner dans `preHandler`), `http/errorHandler.ts` (format d'erreur uniforme, 404, 500 sans fuite de détail), `http/validation.ts` (`parseWith`).
- Session : cookie `session` (JWT `{ sub }`, 8 h, httpOnly, SameSite=Lax, `Secure` en production). `request.currentUser` est rechargé depuis la base à chaque requête protégée.
- Tests : `test/app.ts` (`buildTestApp(db)`), `src/routes/auth.test.ts` ajoute deux routes `/api/_test/*` pour tester les gardes. Vérifié par mutation : garde de rôle neutralisée (2 tests échouent), cookie non httpOnly (1), mot de passe non vérifié (1), utilisateur supprimé accepté (1).
- Vérifié en réel avec `curl` : login 200 + cookie `HttpOnly; SameSite=Lax; Max-Age=28800`, `me` 200, sans cookie 401, logout 204 + cookie effacé, démarrage refusé sans `JWT_SECRET`.
- Contrat : code `INTERNAL_ERROR` (500) ajouté à `docs/openapi.yaml`.
- Limites : voir `DECISIONS.md` (D8).

## Routes salles et réservations (C5-C6)

- `buildApp` accepte `now?: () => Date` (horloge injectable). `test/app.ts` : `buildTestApp(db, now = TEST_NOW)` (2030-01-15T08:00Z) et `loginCookie(app, email)`.
- Salles : `services/rooms.ts`, `routes/rooms.ts` (GET tout connecté ; POST/PUT/DELETE admin). Calendrier : `GET /api/rooms/:id/bookings?from&to` (ISO UTC avec `Z`, fenêtre ≤ 31 jours). Réservations : `routes/bookings.ts` (POST, GET /mine, PUT, DELETE ; l'admin n'a pas de droit particulier en v1).
- Dates de l'API : `z.iso.datetime()` exige le suffixe `Z` ; une date sans fuseau est refusée (400).
- Suppression d'une salle : voir I-07.

## Web (C7)

- `web/src/api/client.ts` : `api<T>(path, {method, body})` (préfixe `/api`, JSON, `ApiError{status, code, message, details}`, 204 → `undefined`). Types à la main dans `api/types.ts` (D10).
- `auth/AuthContext.tsx` (`AuthProvider`, `useAuth`, états loading/anonymous/authenticated, `/auth/me` au chargement), `auth/RequireAuth.tsx`, `auth/LoginPage.tsx`, `layout/Layout.tsx` (le `<h1>` « Réservation de salles » est dans l'en-tête, donc visible aussi sur /login : le test E2E d'accueil reste valide).
- Tests : `src/test/mockApi.tsx` (`mockApi(routes)` remplace `fetch`, une route non prévue fait échouer le test ; `renderApp(path)`), `src/test/setup.ts` (nettoyage). Rendre l'app dans `MemoryRouter` + `AuthProvider`.
- `react-router` 8.5.3 importé depuis `'react-router'`.

## Web : salles et calendrier (C8)

- `api/useQuery.ts` : `useQuery<T>(path | null)` -> `{ data, error, loading, reload }`. `loading` est dérivé (clé de requête), car ESLint (react-hooks v7) interdit `setState` direct dans un effet.
- `rooms/RoomsPage.tsx`, `rooms/RoomPage.tsx` (jour dans l'URL : `/rooms/1?jour=AAAA-MM-JJ`, défaut = aujourd'hui ; créneaux libres 8h-20h calculés par `freeSlots`).
- `lib/dates.ts` : conversions local <-> UTC, `localDayWindow` (sûre aux changements d'heure), `freeSlots`. Les tests web tournent en `TZ=Europe/Paris` (fixé dans `vite.config.ts`).
- Un `datetime-local` renvoie une heure locale : toujours passer par `localInputToIso` avant d'appeler l'API.

## Web : réservations (C9)

- `bookings/BookingForm.tsx` (champs `datetime-local` pas de 15 min, formulaire nommé via `aria-label` : « Nouvelle réservation » ou « Modifier la réservation « titre » »), `BookingListItem.tsx` (Modifier / Annuler uniquement sur ses réservations, boutons nommés « Annuler la réservation « titre » »), `MyBookingsPage.tsx` (`/mes-reservations`), `errors.ts` (`describeError` : message de conflit + créneau occupé en heure locale).
- Sélecteurs utiles pour l'E2E : `getByRole('form', { name: 'Nouvelle réservation' })`, labels « Début », « Fin », « Titre », bouton « Réserver », listes `aria-label` « Réservations du jour » / « Créneaux libres » / « Mes réservations à venir ».
- Le formulaire est prérempli avec le jour affiché de 09:00 à 10:00 (heure locale).

## Web : administration (C10)

- `auth/RequireAdmin.tsx` (affiche « Accès refusé », sans appel API, pour un non-admin), `admin/AdminRoomsPage.tsx` (`/admin/salles`) : formulaires « Nouvelle salle » (Nom, Capacité, bouton « Ajouter la salle ») et « Modifier la salle « nom » » (bouton « Enregistrer »). Suppression en deux temps : « Supprimer la salle « nom » » puis « Confirmer la suppression de « nom » ».
- Le menu « Administration » n'apparaît que pour un admin ; la vraie protection reste l'API (403).

## E2E (C11)

- `e2e/global-setup.ts` : migrations + seed avant la suite. **Le seed vide la base `DATABASE_URL`** (en local : votre base de développement ; en CI : base jetable). `playwright.config.ts` fixe `TZ=Europe/Paris` (aligné sur `timezoneId`).
- `tests/helpers.ts` : `createRoom` (chaque test crée SA salle par l'API admin : indépendance totale, rejouable, parallèle), `apiSession` (session API d'un compte du seed), `bookViaApi`, `loginPage` (connexion du navigateur par l'API), `futureDay(n)`.
- Parcours : `connexion` (connexion/déconnexion, mauvais mot de passe, redirection), `reservation`, `conflit` (refus + message avec le créneau + créneau qui touche accepté), `annulation` (libération du créneau ; pas de bouton ni d'accès sur la réservation d'un autre, API 403), `admin` (non-admin refusé écran + API 403 ; admin crée/supprime une salle), `home`.
- Vérifié : 10 tests, 30 exécutions (`--repeat-each=3`, 8 workers) sans échec. Mutations : message de conflit sans le créneau -> le test conflit échoue ; pré-contrôle supprimé -> test encore vert grâce à la contrainte PostgreSQL (filet de sécurité vérifié de bout en bout).

## Étape D (vérification finale)

- Corrigés : I-02 (limitation de débit du login), I-08 (mutations des routes), I-10 (confirmation d'annulation), I-12 (E2E : base `<nom>_e2e`, ports 3100/5273). Captures dans `docs/screenshots/` (`npm run screenshots -w @booking/e2e`).
- La CI lance aussi `npm audit --omit=dev`. Les 4 alertes restantes sont dans `drizzle-kit` (outil de dev), voir I-14.

## Étape E (déploiement)

- `LOGIN_ACCOUNT_RATE_LIMIT_MAX` et `TRUST_PROXY` (voir `.env.example`). L'E2E fixe les deux limites de connexion à 1000 (`e2e/playwright.config.ts`) : sans cela, les nombreuses connexions du même compte déclenchent le 429.
- `api/src/services/users.ts` (`createUser`, `newUserSchema`, mot de passe ≥ 12 caractères) et `api/src/scripts/create-user.ts` (`npm run user:create -w @booking/api -- --email … --name … --role …`, mot de passe sur stdin). En production : `node api/dist/scripts/create-user.js`.
- Piège : `createRateLimit` de `@fastify/rate-limit` renvoie `isAllowed: false` même sous la limite : tester `isExceeded` (I-23).
- Guide de déploiement validé en local le 26/11/2026 (nginx et Caddy en Docker avec le texte exact du guide, Chromium en HTTPS) : détail dans `docs/DEPLOIEMENT.md`, section « Vérifications effectuées ». Deux défauts corrigés (systemd, Caddy).
- Usage local uniquement (26/11/2026) : I-22, I-24, I-25, I-26, I-28 marquées « sans objet ». Les limites de connexion (par IP et par compte) restent actives en local et ne gênent pas l'usage normal.
- La base de développement `booking` contient une salle « Salle à conserver » ajoutée par une vérification d'isolation de l'E2E : `npm run db:seed -w @booking/api` remet la base à l'état de départ (il vide les tables).

## Étape F (automatisation locale)

- `scripts/setup.mjs`, `scripts/dev.mjs`, `scripts/e2e-setup.mjs`, `scripts/lib/env.mjs` (+ `scripts/env.test.mjs`, lancé par `npm test` via `node --test scripts/`). Décision D13.
- `prepareEnv` ne renvoie jamais le secret et ne remplace qu'un secret vide ou `change-me…`. Le seed accepte `--if-empty` (`seedIfEmpty`) : `setup` peut être relancé sans perdre de données.
- Piège de test : ne jamais faire `pgrep -f "scripts/dev.mjs"` dans une commande qui contient ce texte (elle se trouve elle-même et se tue) ; utiliser le PID enregistré.
- Nettoyage de test : un `rm -rf` avec une variable shell est refusé par le contrôle de sécurité ; écrire `"${S:?}"/chemin`.
