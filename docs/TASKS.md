# TASKS

Statuts : `todo` / `doing` / `done`. Variante CV validée le 26/11/2026 (voir DECISIONS.md). Parallélisable : non partout par défaut (voir DECISIONS D9).

## Étape B – Fondations

| Id  | Tâche                                                                                                      | Dép. | Parall.            | Statut | Validation                                                 |
| --- | ---------------------------------------------------------------------------------------------------------- | ---- | ------------------ | ------ | ---------------------------------------------------------- |
| B1  | Dépôt privé GitHub, README, MIT, `.gitignore`, `.env.example`                                              | –    | non (base de tout) | done   | `gh repo view` privé                                       |
| B2  | Workspace npm + tsconfig strict + ESLint/Prettier ; test de compat TS 6.0.3 (tsc, vitest, vite, eslint)    | B1   | non                | done   | `npx tsc -b`, `eslint .` verts                             |
| B3  | Squelettes `api` (Fastify, route /health), `web` (page d'accueil), `e2e` ; `docker-compose.yml` PostgreSQL | B2   | non                | done   | build + tests unitaires verts, `docker compose up -d` sain |
| B4  | Navigateurs Playwright sous WSL2 (sudo : accord requis), test E2E « accueil s'affiche »                    | B3   | non                | done   | test vert en headless                                      |
| B5  | CI GitHub Actions (service postgres, lint, tests, build, job E2E, artefacts) + `CLAUDE.md`                 | B4   | non                | done   | CI verte                                                   |

## Étape C – Exécution

| Id  | Tâche                                                                                                            | Dép.       | Parall. | Statut | Validation                        |
| --- | ---------------------------------------------------------------------------------------------------------------- | ---------- | ------- | ------ | --------------------------------- |
| C1  | Schéma Drizzle + migrations (dont `btree_gist` et contrainte d'exclusion), script de seed (users argon2, salles) | B5         | non     | done   | migration appliquée, test du seed |
| C2  | Règle de non-chevauchement (fonction pure) + tests unitaires **d'abord**                                         | C1         | non     | done   | cas listés dans SPEC verts        |
| C3  | Service de réservation (passé, durée, grille 15 min ; 23P01 → 409)                                               | C2         | non     | done   | tests service sur PostgreSQL      |
| C4  | Authentification : login/logout/me, hachage, JWT cookie, rôles                                                   | C1         | non     | done   | tests API 401/403                 |
| C5  | Endpoints salles (CRUD admin)                                                                                    | C4         | non     | done   | tests API                         |
| C6  | Endpoints réservations (CRUD, mes réservations, 409 clair)                                                       | C3, C4, C5 | non     | done   | tests API incl. concurrence       |
| C7  | Web : login, garde de routes, client API                                                                         | C4         | non     | done   | tests composants                  |
| C8  | Web : liste des salles, calendrier d'une salle                                                                   | C5, C7     | non     | done   | tests composants                  |
| C9  | Web : créer/modifier/annuler, mes réservations, message de conflit                                               | C6, C8     | non     | done   | tests composants                  |
| C10 | Web : admin salles                                                                                               | C5, C7     | non     | done   | tests composants                  |
| C11 | E2E : connexion ; réservation ; conflit ; annulation ; action admin refusée                                      | C9, C10    | non     | done   | `npx playwright test` vert        |

## Étape D – Vérification finale

| Id  | Tâche                                                        | Dép. | Statut |
| --- | ------------------------------------------------------------ | ---- | ------ |
| D1  | Tout lancer (lint, tests, build, E2E), pousser, CI verte     | C11  | done   |
| D2  | Revue du diff global (secrets, TODO, code mort), docs à jour | D1   | done   |
| D3  | 2 captures dans le README (salles, calendrier)               | D1   | done   |
| D4  | Rapport final                                                | D3   | done   |

## Étape E – Préparation du déploiement

| Id  | Tâche                                                                      | Dép. | Statut | Validation                                                                                                                                                |
| --- | -------------------------------------------------------------------------- | ---- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Limite de connexions par compte + `TRUST_PROXY` (I-17)                     | D4   | done   | tests API (163 verts), 9 mutations tuées, essai en production locale                                                                                      |
| E2  | Création de comptes en production (`create-user`, mot de passe stdin)      | D4   | done   | tests + création d'un admin sur base jetable, codes de sortie vérifiés                                                                                    |
| E3  | `docs/DEPLOIEMENT.md` (procédure, variables, proxy, systemd, contrôles)    | E1   | done   | procédure rejouée avec le build compilé ; nginx et Caddy testés en Docker (HTTPS auto-signé), unité systemd vérifiée par `systemd-analyze` (non démarrée) |
| E4  | Valider le guide : nginx, Caddy, systemd, `TRUST_PROXY`, Chromium en HTTPS | E3   | done   | résultats dans DEPLOIEMENT.md ; 2 défauts corrigés (I-27, I-29)                                                                                           |

## Étape F – Automatisation du démarrage local

| Id  | Tâche                                                                                                      | Dép. | Statut | Validation                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------------- | ---- | ------ | -------------------------------------------------------------------------------------------- |
| F1  | `npm run setup` (`.env` + secret aléatoire, install, PostgreSQL, migrations, seed si base vide), rejouable | D4   | done   | 11 tests `node:test`, 5 mutations tuées, essai sur un clone neuf isolé (1re et 2e exécution) |
| F2  | `npm run dev` (API + web, sorties préfixées, arrêt propre)                                                 | F1   | done   | essai réel : santé, proxy, connexion, Ctrl+C sans processus restant                          |
| F3  | `npm run e2e:setup`, `db:reset`, seed `--if-empty`                                                         | F1   | done   | `e2e:setup` exécuté ; 2 tests API du seed `--if-empty`                                       |

## Étape G – Serveur MCP, agent et chat

| Id  | Tâche                                                                                                | Dép. | Statut | Validation                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------- | ---- | ------ | -------------------------------------------------------------------------------------------------- |
| G1  | Service `availability` + `exports` d'`api/`                                                          | F3   | done   | 8 tests Vitest                                                                                     |
| G2  | Serveur MCP `mcp/` (3 outils, schémas Zod stricts, erreurs `isError`)                                | G1   | done   | 15 tests dont transport mémoire ; essai réel en stdio                                              |
| G3  | Agent `agent/` (boucle manuelle, confirmation avant écriture)                                        | G2   | done   | 11 tests ; mutation du garde-fou : 6 tests échouent                                                |
| G4  | Chat `chat/` (Next.js, route NDJSON, cartes d'action, Confirmer/Refuser)                             | G3   | done   | 12 tests ; `next build` OK                                                                         |
| G6  | Chat authentifié (option A), contrôle d'origine, limites, état signé et à usage unique               | G4   | done   | 49 tests chat, 7 mutations tuées, essai réel API + chat compilé (401/403/429, session MCP ouverte) |
| G7  | Outils list/update/cancel, historique par onglet, MCP en mémoire, `setup` génère `CHAT_STATE_SECRET` | G6   | done   | 22 tests mcp, 15 agent, 16 scripts                                                                 |
| G5  | Essai réel avec une clé Anthropic (« Réserve-moi une salle demain à 10 h »)                          | G4   | todo   | à faire par l'auteur : `ANTHROPIC_API_KEY` et `MCP_USER_EMAIL` requis, non testé ici               |
