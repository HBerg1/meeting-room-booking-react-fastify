# meeting-room-booking-react-fastify

Application de réservation de salles de réunion entre collègues. Règle métier centrale : **deux réservations d'une même salle ne peuvent pas se chevaucher** (intervalles `[début, fin)` : deux réservations qui se touchent sont autorisées). Elle est garantie à deux niveaux : une vérification applicative qui produit un message clair, et une contrainte d'exclusion PostgreSQL qui protège même en cas de demandes simultanées.

|                 Liste des salles                 |                   Calendrier d'une salle                   |
| :----------------------------------------------: | :--------------------------------------------------------: |
| ![Liste des salles](docs/screenshots/salles.png) | ![Calendrier d'une salle](docs/screenshots/calendrier.png) |

## Méthode de développement

Projet développé avec Claude Code, en développement piloté par spécification : la spec, le plan, les tâches et les décisions sont dans `docs/`, relus et validés par l'auteur.

## Fonctions

- Connexion par cookie de session (`HttpOnly`, `SameSite=Lax`), mots de passe hachés en argon2id, limitation des tentatives de connexion par adresse IP et par compte. Cookie `Secure` en production.
- Liste des salles, calendrier d'un jour avec créneaux libres, réservation, modification et annulation de **ses** réservations, page « Mes réservations ».
- Refus des créneaux en conflit avec un message indiquant le créneau déjà occupé ; refus des créneaux passés, hors grille de 15 minutes ou de plus de 8 heures.
- Rôle administrateur : création, modification et suppression des salles.

## Stack

- `web/` : React 19 + TypeScript (Vite), `react-router`, `fetch` + hooks
- `api/` : Node.js 26 + TypeScript, Fastify, Drizzle ORM, PostgreSQL 19, Zod
- `e2e/` : tests de bout en bout Playwright
- Outils : Vitest, ESLint + Prettier, GitHub Actions, npm workspaces

## Démarrage rapide

Prérequis : Node.js 26 (voir `.nvmrc`), npm 11, Docker démarré.

```bash
npm run setup   # une seule fois (rejouable sans risque)
npm run dev     # API sur http://127.0.0.1:3000 et web sur http://127.0.0.1:5173
```

`npm run setup` fait, dans l'ordre : création de `.env` avec un `JWT_SECRET` aléatoire (jamais affiché, jamais écrasé s'il est déjà bon), `npm install`, démarrage de PostgreSQL (`docker compose up -d --wait`), migrations, puis seed des comptes de test **seulement si la base n'a encore aucun compte** (aucune donnée n'est perdue en le relançant). `npm run dev` lance l'API et le web ensemble (sorties préfixées `[api]` et `[web]`) ; Ctrl+C arrête les deux.

Pour repartir d'une base vide avec les comptes de test : `npm run db:reset` (**vide les tables** de la base de développement).

<details>
<summary>Les mêmes étapes à la main</summary>

```bash
cp .env.example .env          # puis remplacer JWT_SECRET : openssl rand -base64 48
npm install
docker compose up -d --wait   # PostgreSQL
npm run db:migrate -w @booking/api
npm run db:seed -w @booking/api   # comptes et salles de test (vide les tables)
npm run dev -w @booking/api       # dans un terminal
npm run dev -w @booking/web       # dans un autre terminal
```

</details>

Comptes de test créés par le seed (mot de passe commun : `mot-de-passe-de-test`) :

| Compte               | Rôle           |
| -------------------- | -------------- |
| `admin@example.test` | administrateur |
| `bob@example.test`   | utilisateur    |
| `chloe@example.test` | utilisateur    |

## Commandes

| Commande                                   | Rôle                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| `npm run setup`                            | installation en une commande (voir plus haut)                                        |
| `npm run dev`                              | lance l'API et le web ensemble                                                       |
| `npm run db:reset`                         | migrations + seed : base de développement remise à zéro (**vide les tables**)        |
| `npm run lint` / `npm run format:check`    | ESLint / Prettier (`npm run format` corrige)                                         |
| `npm run typecheck`                        | TypeScript strict sur les trois workspaces                                           |
| `npm test`                                 | tests des scripts, de l'API et du web ; PostgreSQL doit tourner                      |
| `npm run build`                            | build de l'API (`api/dist`) et du web (`web/dist`)                                   |
| `npm run e2e:setup`                        | prépare les tests E2E (Chromium) ; indique la commande `sudo` si elle est nécessaire |
| `npm run test:e2e`                         | tests de bout en bout (voir ci-dessous)                                              |
| `npm run screenshots -w @booking/e2e`      | régénère les captures d'écran de `docs/screenshots/`                                 |
| `npm run db:generate -w @booking/api`      | génère une migration après modification du schéma                                    |
| `npm run user:create -w @booking/api -- …` | crée un compte (mot de passe lu sur l'entrée standard), voir `docs/DEPLOIEMENT.md`   |

## Tests E2E

```bash
npm run e2e:setup   # une fois : télécharge Chromium et vérifie qu'il démarre
npm run test:e2e
```

Sous Linux/WSL, `e2e:setup` peut répondre qu'il manque des bibliothèques système : il affiche alors la commande exacte à lancer vous-même dans un terminal normal (elle demande `sudo`, donc elle ne peut pas être automatisée) : `sudo env "PATH=$PATH" npx playwright install-deps chromium`.

Playwright démarre lui-même l'API et le web sur des **ports dédiés** (3100 et 5273) avec une **base dédiée** `<nom>_e2e` (créée, migrée puis réinitialisée par le seed avant la suite) : la base de développement n'est jamais touchée et l'on peut garder ses serveurs de développement allumés. Chaque test crée sa propre salle : les tests sont indépendants et rejouables.

## API

Contrat complet : [`docs/openapi.yaml`](docs/openapi.yaml). Toutes les erreurs ont le format `{ "error": { "code", "message", "details?" } }`.

| Route                                                                             | Accès                                   |
| --------------------------------------------------------------------------------- | --------------------------------------- |
| `POST /api/auth/login`, `logout`, `GET /api/auth/me`                              | public / session                        |
| `GET /api/rooms`, `GET /api/rooms/:id/bookings?from&to`                           | utilisateur connecté                    |
| `POST`, `PUT`, `DELETE /api/rooms[/:id]`                                          | administrateur                          |
| `POST /api/bookings`, `GET /api/bookings/mine`, `PUT`, `DELETE /api/bookings/:id` | utilisateur connecté (ses réservations) |

## Documentation

Tout est dans `docs/` : `SPEC.md` (règles métier), `PLAN.md` (architecture, versions), `TASKS.md` (avancement), `DECISIONS.md` et `ALTERNATIVES.md` (choix techniques justifiés), `DEPLOIEMENT.md` (mise en production, optionnel : usage local seulement pour l'instant), `ISSUES.md` (écarts et limites connus), `RAPPORT_FINAL.md` (bilan), `HANDOFF.md` (reprise de travail).

## Limites connues

Pas d'inscription en ligne (comptes créés par seed, ou par `create-user` en production), pas de réservations récurrentes ni d'e-mails, limitation de débit en mémoire (une seule instance) et limitée à la connexion, pas de révocation des sessions avant leur expiration (8 h). Détail dans `docs/ISSUES.md`.

## Licence

MIT, voir `LICENSE`.
