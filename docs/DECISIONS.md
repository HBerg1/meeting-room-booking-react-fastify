# DECISIONS (« variante CV » choisie par l'utilisateur le 26/11/2026)

Alternatives détaillées avec pour/contre : voir `ALTERNATIVES.md`.
Format : contexte · options · choix · coût · condition de révision.

## D1 – TypeScript 6.x (et non 7)

Options : TS 7.0.2 · TS 6.0.3 (dernière 6.x vérifiée).
Choix : **TS 6.0.3**. Pour : compatible `typescript-eslint` 8.74 (`typescript <6.1.0`), donc ESLint complet (D6) ; écosystème entier supporté. Contre : version précédente, pas de compilateur natif. Conséquence directe de D6 (ESLint choisi pour le CV).
**Vérifié le 26/11/2026** (projet jetable) : TS 6.0.3 + Vite 8.3.8 + plugin-react 6.3.0 + Vitest 5.1.2 + ESLint 10.15.0 + typescript-eslint 8.74.0 + Prettier 3.10.1 : `tsc`, `vitest run`, `vite build` et `eslint` passent, sans conflit de version de TypeScript. Un essai de TS 7.0.2 avec Drizzle a aussi réussi (`tsc` strict OK), ce qui laisse la porte ouverte.
Révision : typescript-eslint supporte TS 7 → migrer vers TS 7.

## D2 – Framework API : Fastify 5

Options : Express 5.3 · Fastify 5.12 · Hono.
Choix : **Fastify** (le plus « industrie » après Express, mais avec types, validation par schéma et `inject()` pour tester sans port). Express écarté : types séparés, pas de validation, plus de code répétitif. Coût : ~15 dépendances, notion de plugins. Révision : si l'équipe cible impose Express.

## D3 – Base de données : PostgreSQL 19 (docker-compose)

Options : SQLite · PostgreSQL.
Choix : **PostgreSQL** (image `postgres:19-alpine`, vérifiée : PostgreSQL 19.0). Pour : réaliste, vraie concurrence, et **contrainte d'exclusion native** (`EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at) WITH &&)` avec l'extension `btree_gist`) : la base elle-même interdit les chevauchements, même en cas de course. Contre : Docker requis en dev et en CI ; un port et une base par worktree.
Complexité : 1 service `docker-compose`, variable `DATABASE_URL`. Révision : Docker indisponible → SQLite.

## D4 – Accès aux données : Drizzle ORM

Options : SQL direct · Drizzle · Prisma.
Choix : **Drizzle** (`drizzle-orm` 0.45.4 + `drizzle-kit` 0.31.11 pour les migrations, pilote `pg` 8.23.1). Pour : requêtes typées proches du SQL, léger, testé avec TS. Contre : schéma et migrations à maintenir ; la contrainte d'exclusion sera écrite en SQL dans une migration (Drizzle ne la modélise pas : `drizzle-kit generate --custom` crée un fichier SQL de migration). **Vérifié le 26/11/2026** sur PostgreSQL 19.0 : migration appliquée par `drizzle-kit migrate` ; réservations qui se touchent acceptées, chevauchement partiel et inclusion refusés (erreur `23P01`, contrainte `bookings_no_overlap`), autre salle acceptée, 2 insertions simultanées du même créneau : 1 réussit, 1 rejetée. Côté Node, le code d'erreur est dans `error.cause.code` (Drizzle enveloppe l'erreur de `pg`). Une contrainte `CHECK (ends_at > starts_at)` complète le tout. Prisma écarté : lourd (372 Mo), génération de code, CLI en RC.
Révision : migrations impossibles à exprimer → SQL brut pour ce cas.

## D5 – Côté React

`fetch` + hooks (pas de TanStack Query) · champs natifs · CSS simple · `react-router`. Contre : chargement/erreurs à la main. Révision : invalidations répétées → TanStack Query.

## D6 – Lint/format : ESLint + typescript-eslint + Prettier

Options : Biome · ESLint+Prettier.
Choix : **ESLint 10 + typescript-eslint 8.74 + Prettier 3.10** (standard de l'industrie, règles React hooks). Contre : 3 outils, bloque TS 7 (D1). Révision : TS 7 jugé prioritaire → Biome.

## D7 – Workspace : npm workspaces (`api`, `web`, `e2e`)

Un lockfile, un `npm ci` en CI. Contre : hoisting.

## D8 – Authentification

- Hachage : **`argon2`** 0.45.2 (argon2id, module natif avec binaires précompilés ; npm 11 demande d'approuver son script). Alternative testée : `crypto.argon2Sync` de Node 26 (0 dépendance) ; stabilité de l'API non vérifiée → repli possible.
- Session : JWT (`@fastify/jwt` 10.2.9) dans un cookie `httpOnly` (`@fastify/cookie` 11.1.5), `SameSite=Lax`, proxy Vite pour rester même origine.
  Révision : client mobile → header Authorization.
  **Limites assumées (C4)** : pas de limitation de débit sur `/auth/login` (à ajouter avec `@fastify/rate-limit` avant une mise en production) ; pas de jeton anti-CSRF (cookie `SameSite=Lax` + corps JSON uniquement) ; la déconnexion efface le cookie mais le jeton reste valide 8 h s'il a été copié (pas de liste de révocation). **Mise à jour (déploiement)** : limite par IP (10/min) **et** par compte (10 par quart d'heure, emails inexistants compris) ; `TRUST_PROXY` configurable ; compteurs en mémoire (une instance) ; comptes créés par `create-user` (mot de passe sur stdin). Le rôle est relu en base à chaque requête, donc un compte supprimé ou rétrogradé est refusé immédiatement.

## D9 – Parallélisation et subagents

Séquentiel, seul, aucun subagent, une fenêtre tmux (+ `dev` pour les serveurs). Gain du parallèle faible sur ~14 tâches. Révision : après gel du contrat si C-web devient bloquant.

## D10 – Contrat d'API

OpenAPI (`docs/openapi.yaml`) comme source ; Zod 4.6.7 côté API, appelé directement par un helper `parseWith` (`api/src/http/validation.ts`) ; types web à la main. **Révisé en C4 (27/11/2026 : `fastify-type-provider-zod` écarté)** : il impose `@fastify/swagger` en peer dependency obligatoire, inutile ici, et le helper fait la même chose en 10 lignes. Contre : les types des requêtes viennent de `z.output` à la main, pas d'une inférence automatique des routes. Révision : dérive → `openapi-typescript`.

## D11 – Concepts IA

CLAUDE.md et spec-driven : oui. Hooks (un hook de formatage Prettier serait possible mais la CI suffit), skills, subagents, Playwright MCP : non.

## D12 – Tests API avec PostgreSQL

Options : base de test dans le service docker-compose (une base par run, schéma recréé) · Testcontainers (12.2.2, lance un conteneur par suite). Choix : **service docker-compose**, base de test dédiée (`booking_test`) ; en CI, service `postgres` de GitHub Actions. Pour : simple, identique en local et CI. Contre : Docker doit tourner avant `npm test`. Révision : isolation par suite nécessaire → Testcontainers.

## D13 – Automatiser l'installation et le lancement (`npm run setup`, `npm run dev`, `npm run e2e:setup`)

**Contexte** : le README demandait 7 commandes manuelles dont un secret à générer et copier à la main, et deux terminaux pour les serveurs.
**Options** :

- _Ne rien ajouter_ (README seul) : pour : zéro code ; contre : erreurs fréquentes (secret oublié, Docker non démarré, seed qui efface des données au mauvais moment).
- _Scripts Node maison sans dépendance_ (`scripts/*.mjs`) : pour : rien à installer, testables (`node:test`), comportement explicite (messages d'erreur clairs, rejouable) ; contre : une centaine de lignes à maintenir.
- _Dépendances `concurrently` / `npm-run-all` / `make`_ : pour : standard connu ; contre : dépendance de plus (chaîne d'approvisionnement) pour un besoin couvert en 50 lignes, et rien pour générer le secret.
  **Choix** : scripts maison. Le seed gagne `--if-empty` pour que `setup` soit rejouable sans perte. Les étapes qui demandent `sudo` ne sont pas automatisées : le script affiche la commande.
  **Coût en complexité** : 3 scripts, 11 tests, 1 option de seed. **Révision** : si les scripts dépassent ~300 lignes ou doivent gérer Windows natif.

## D14 – Serveur MCP (`mcp/`) : accès aux données

**Contexte** : exposer salles, disponibilités et réservation à un agent. **Options** : _services de `api/` en direct_ (import via `exports` de `@booking/api`) · _API HTTP_ (login + cookie) · _SQL indépendant_. **Choix** : services en direct, avec l'utilisateur fixe `MCP_USER_EMAIL` (jamais fourni par l'agent). Pour : réutilise `createBooking` (non-chevauchement, grille 15 min, passé) sans doubler la règle ; contre : le MCP dépend du code interne d'`api/` et accède à la base sans passer par l'authentification HTTP. Dépendance ajoutée : `@modelcontextprotocol/sdk` 1.32.2. Nouveau service `availability.ts` (`isRoomAvailable`, `listAvailableRooms`). Outils : `list_rooms`, `check_availability` (lecture), `create_booking` (écriture). **Révision** : usage multi-utilisateur → passer par l'API HTTP.

## D15 – Agent (`agent/`) : API Anthropic et confirmation humaine

**Choix** : `@anthropic-ai/sdk` 1.16.0 et **boucle manuelle** (pas de tool runner) pour pouvoir s'arrêter. Garde-fou **dans le code, pas dans le prompt** : un outil de la liste blanche `WRITE_TOOLS` (`mcp/src/schemas.ts`) n'est jamais exécuté ; la boucle renvoie `confirmation_required` et rend un état sérialisable, la reprise (`resume`) n'exécute que sur `approved` et **revalide les arguments avec Zod** (l'état transite par le navigateur). Plafond de 8 appels au modèle. Pour : la sécurité ne dépend pas du modèle ; contre : état renvoyé par le client (non signé : acceptable en usage local mono-utilisateur). **Mise à jour** : l'état est un jeton signé HMAC-SHA256 (`chat/lib/stateToken.ts`, secret `CHAT_STATE_SECRET`, validité 30 min), lié à l'utilisateur ; le navigateur ne voit que le jeton. Une décision ne peut être prise qu'une fois (mémoire du processus). **Révision** : plusieurs instances → état et anti-rejeu côté serveur partagé (base ou Redis).

## D16 – Chat : Next.js séparé de `web/`

**Choix** : workspace `chat/` en Next.js 16.4.6 (App Router, `fetch` + hooks, pas de lib d'état, cf. D5) ; `web/` (Vite) reste inchangé. La route `POST /api/chat` valide le corps avec Zod et diffuse les événements de l'agent en NDJSON ; la clé `ANTHROPIC_API_KEY` reste côté serveur. Le MCP est lancé en sous-processus stdio par requête. `transpilePackages` pour les workspaces en TypeScript brut. Contre : deux fronts à maintenir. **Révision** : fusionner si le chat devient la seule interface.

## D17 – Chat authentifié, MCP au nom de l'utilisateur connecté (option A)

**Contexte** : le MCP écrivait au nom d'un compte fixe et `/api/chat` était ouvert. **Options** : _A_ le chat vérifie la session auprès de l'API et lance le MCP avec le `userId` obtenu · _B_ le MCP passe par l'API HTTP avec le jeton de l'utilisateur (nouvelle voie `Authorization`, endpoint de disponibilités, `openapi.yaml`). **Choix : A.**
**Mise en œuvre** : `GET /api/auth/me` de l'API avec le seul cookie `session` (le chat ne connaît pas `JWT_SECRET`) ; indisponibilité de l'API = 503, jamais « laisser passer ». Le MCP tourne **en mémoire** (`InMemoryTransport`, même protocole, pas de sous-processus) avec `createServer({ db, userId })` : le `userId` vient de la session, jamais du modèle. `MCP_USER_EMAIL` ne sert plus qu'au serveur stdio autonome (`mcp/src/main.ts`).
**Garde-fous du chat** : `Origin` obligatoire et égal à `Host` (ou `CHAT_ALLOWED_ORIGINS`) ; limite par utilisateur (`CHAT_RATE_LIMIT_PER_MINUTE`, 10) et quota de messages par jour (`CHAT_DAILY_MESSAGE_LIMIT`, 100) ; jeton lié à l'utilisateur et à usage unique pour les décisions.
**Outils** : `list_my_bookings` (lecture), `update_booking` et `cancel_booking` (écriture, donc confirmation automatique via `WRITE_TOOL_SCHEMAS`). Seuls des outils de niveau « utilisateur » sont exposés : les contrôles de rôle (`requireRole`) vivent dans les routes, pas dans les services ; **ne jamais exposer d'outil d'administration sans les reproduire**.
**Limites assumées** : le processus du chat détient les identifiants de la base ; compteurs et anti-rejeu en mémoire (une instance) ; cookie partagé entre ports grâce à `localhost` (pas de domaine distinct). **Révision** : exposition hors local, clients MCP externes ou outils d'administration → option B.
