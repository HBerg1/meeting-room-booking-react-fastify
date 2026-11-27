> **Choix final (26/11/2026) : variante CV** (Fastify, PostgreSQL + Drizzle, argon2, ESLint + Prettier, TS 6.0.3). Voir `DECISIONS.md`.

# ALTERNATIVES – comparaison des choix proposés (26/11/2026)

Document de relecture. Chaque choix a au moins une alternative, avec pour/contre. Les chiffres viennent de `npm view` et de l'API de téléchargements npm (semaine du 26/11/2026). « Non vérifié » = pas testé.
Ce document complète `DECISIONS.md` (qui reste la référence une fois les choix validés).

> Avertissement sur « safe » : je n'ai audité le code d'aucun paquet. Mes indicateurs sont : licence, nombre de dépendances, téléchargements, activité, nombre de mainteneurs, dépôt public. Un paquet très utilisé n'est pas garanti sans faille ; le vrai risque commun à tous est la chaîne d'approvisionnement npm (paquet piégé). Mitigations proposées en bas.

---

## 1. Hono (framework API) – D2

**C'est quoi ?** Un petit framework web TypeScript (comme Express, mais récent). Il reçoit les requêtes HTTP, les route vers tes fonctions et renvoie du JSON. Basé sur les standards web (`Request` / `Response`), il tourne sur Node, Cloudflare, Deno, Bun.

**Safe ?** Indicateurs : licence MIT, **0 dépendance** (donc très peu de surface d'attaque), ~112 M téléchargements/semaine, dépôt public `honojs/hono`, publié hier (très actif). Aucune alerte repérée dans `npm install` (non audité en profondeur).

| Option                  | Pour                                                                                                              | Contre                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Hono 4.13** (proposé) | 0 dépendance ; TypeScript natif ; `app.request()` teste sans ouvrir de port ; JWT, cookies et validation intégrés | moins connu en entreprise qu'Express ; écosystème de plugins plus petit          |
| Express 5.3             | le plus répandu (~210 M/sem) ; énormément de tutoriels                                                            | ~28 dépendances directes ; types TypeScript séparés ; pas de validation intégrée |
| Fastify 5.12            | rapide, mature, validation par schéma intégrée, `inject()` pour les tests                                         | ~15 dépendances ; plus de concepts (plugins, encapsulation)                      |
| Node `http` seul (rien) | zéro dépendance                                                                                                   | il faut réécrire routage, cookies, JWT : plus complexe                           |

**Recommandation :** Hono (le plus simple à tester et le moins de dépendances). Pour un CV, Express ou Fastify sont plus « reconnus » : choix à faire selon l'objectif.
**Condition de revenir dessus :** besoin d'un plugin que seul Fastify/Express fournit.

---

## 2. Biome (lint + format) – D6

**C'est quoi ?** Un outil écrit en Rust qui remplace ESLint (lint) et Prettier (format) en un seul binaire, beaucoup plus rapide. Il lit le code lui-même et n'utilise pas le compilateur TypeScript.

**Safe ?** Licence MIT/Apache-2.0, ~30 M téléchargements/semaine, dépôt public `biomejs/biome`, publié il y a 2 jours. C'est un outil de **développement** : il n'est pas livré dans l'application. Il s'installe sous forme de binaire précompilé par plateforme (comme esbuild) : le risque est celui de tout outil de dev (chaîne d'approvisionnement). Pas d'accès réseau nécessaire à l'exécution.

| Option                                   | Pour                                                                                             | Contre                                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| **Biome 2.6.9** (proposé)                | 1 outil, 1 fichier de config ; rapide ; **compatible TS 7** (n'utilise pas l'API du compilateur) | moins de règles qu'ESLint ; règles React hooks moins complètes ; plugins limités           |
| ESLint 10 + typescript-eslint + Prettier | standard de l'industrie ; énormes écosystème et règles                                           | **typescript-eslint 8.74 exige `typescript <6.1.0` → bloque TS 7** ; 3 outils à configurer |
| ESLint + Prettier avec TS 6.x            | écosystème complet                                                                               | on renonce à TS 7                                                                          |
| Rien (juste `tsc`)                       | zéro outil                                                                                       | pas de style homogène, pas de règles                                                       |

**Recommandation :** Biome, parce que TS 7 est un objectif de la consigne et qu'il simplifie.
**Condition de revenir dessus :** règle indispensable manquante → ESLint avec TS 6.x.

---

## 3. Argon2 (hachage des mots de passe) – D8

**C'est quoi ?** Un algorithme qui transforme un mot de passe en empreinte irréversible, volontairement lent et gourmand en mémoire pour décourager le « crack » par force brute. Argon2 a gagné le concours Password Hashing Competition (2015). La variante **argon2id** est celle recommandée par l'OWASP. Le mot de passe n'est jamais stocké en clair.

**Safe ?** L'algorithme : oui, c'est la référence actuelle (avec bcrypt et scrypt acceptables). Côté paquets :

**Nouveauté vérifiée : Node 26 intègre `crypto.argon2Sync` / `crypto.argon2`** (testé : argon2id, ~30 ms avec 19 Mio de mémoire et 2 passes). C'est une fonction de la bibliothèque standard : **aucun paquet à installer**. Statut de stabilité de cette API : non vérifié (à confirmer dans la doc Node avant de figer).

| Option                                                       | Pour                                                                | Contre                                                                                                                  |
| ------------------------------------------------------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **`node:crypto` argon2id intégré** (nouvelle recommandation) | 0 dépendance, 0 compilation native ; algo OWASP ; maintenu par Node | API bas niveau : je gère moi-même le sel et le format de stockage (peu de code, mais à tester) ; stabilité non vérifiée |
| `@node-rs/argon2` 2.2.2 (proposé avant)                      | API simple (`hash`/`verify`) ; binaires précompilés                 | 1 seul mainteneur ; ~3,1 M/sem ; dépendance native                                                                      |
| `argon2` 0.45.2 (node-argon2)                                | très utilisé (~3,6 M/sem) ; bibliothèque C de référence             | 4 dépendances ; module natif ; 1 mainteneur ; version 0.x                                                               |
| bcrypt 6.0                                                   | ~8,2 M/sem ; éprouvé depuis 20 ans                                  | module natif ; limite à 72 octets ; moins résistant au matériel GPU qu'argon2                                           |
| `crypto.scrypt`                                              | intégré aussi, accepté par l'OWASP                                  | un peu moins recommandé qu'argon2id                                                                                     |

**Recommandation (mise à jour) :** argon2id via `node:crypto` si la stabilité de l'API est confirmée ; sinon `@node-rs/argon2`.
Je mets à jour D8 si tu valides.
**Condition de revenir dessus :** API instable ou format de hash à partager avec un autre service.

---

## 4. ORM : pourquoi pas ? (D4) – tests réels

Un ORM est une couche qui traduit des objets TypeScript en SQL. Ici : 4 tables (users, rooms, bookings) et une requête critique (le chevauchement) qu'on veut lire en SQL clair.

**Ce que j'ai testé (dans un dossier jetable, hors du projet) :**

- **Drizzle 0.45.4 + better-sqlite3 + TS 7.0.2** : la requête de chevauchement compile en `strict` avec TS 7 (`tsc` OK) et renvoie le bon résultat (1 conflit détecté). Contrainte rencontrée : npm 11 bloque les scripts d'installation par défaut ; il a fallu approuver la compilation native de `better-sqlite3` (`npm install-scripts approve`). Drizzle n'a **pas de pilote `node:sqlite`** dans ses dépendances optionnelles (il faut better-sqlite3 ou libsql), donc choisir Drizzle ferait abandonner `node:sqlite` (D3).
- **Prisma 7.10.1 (SQLite)** : `prisma generate` fonctionne (client généré). Je n'ai **pas** testé les requêtes (non vérifié). Observations : `node_modules` de 372 Mo contre 78 Mo pour Drizzle ; étape de génération de code ; **le tag npm `latest` de la CLI `prisma` est `8.0.0-rc.35` (release candidate) alors que `@prisma/client` `latest` est 7.10.1** : versions désalignées, donc je resterais sur 7.10.x par prudence si Prisma était retenu.

**Safe ?** Les deux : licence Apache-2.0, très utilisés (Drizzle ~48,7 M/sem, Prisma ~24 M/sem), activement maintenus, sociétés derrière. Pas de souci de sécurité identifié ; le sujet est la complexité, pas le risque.

| Option                                      | Pour                                                                                                          | Contre                                                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **SQL direct avec `node:sqlite`** (proposé) | 0 dépendance ; la requête de chevauchement est lisible telle quelle ; transaction `BEGIN IMMEDIATE` explicite | requêtes et types écrits à la main ; risque de typo SQL (limité par les tests)                                        |
| Drizzle                                     | requêtes typées, proche du SQL ; léger (78 Mo) ; testé OK avec TS 7                                           | + 2 dépendances et une compilation native ; abandon de `node:sqlite` ; schéma à maintenir en double (TS + migrations) |
| Prisma                                      | schéma déclaratif, migrations et client typé très confortables                                                | lourd (372 Mo) ; génération de code ; CLI en RC ; désalignement de versions ; plus de « magie » pour 4 tables         |
| Kysely (query builder)                      | requêtes typées sans ORM                                                                                      | dépendance de plus ; non testé                                                                                        |

**Recommandation :** rester en SQL direct (le plus simple pour ce besoin). **Si tu veux montrer un ORM sur le CV, Drizzle est le meilleur candidat** (testé, léger, proche du SQL) ; il impose better-sqlite3 à la place de `node:sqlite`.
**Condition de revenir dessus :** plus de ~10 tables ou migrations fréquentes.

---

## 5. Base de données – D3

| Option                                                       | Pour                                                                                           | Contre                                                                             |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **`node:sqlite`** (proposé, `require` testé OK sous Node 26) | 0 dépendance ; 1 fichier par worktree ; pas de Docker                                          | stabilité de l'API non vérifiée ; pas de pilote Drizzle ; une seule instance d'API |
| `better-sqlite3` 13.2                                        | mature, rapide, compatible Drizzle                                                             | module natif (npm 11 demande d'approuver son script)                               |
| PostgreSQL (docker-compose)                                  | réaliste en entreprise ; vraie concurrence ; contrainte d'exclusion native sur les intervalles | Docker en dev et CI ; plus de configuration ; une base par worktree à gérer        |

**Recommandation :** `node:sqlite`. Pour un CV orienté « prod », PostgreSQL est plus parlant mais plus lourd.

## 6. Framework React : état, formulaires, style, routage – D5

| Sujet       | Proposé                 | Alternative           | Pour (proposé)               | Contre (proposé)                     |
| ----------- | ----------------------- | --------------------- | ---------------------------- | ------------------------------------ |
| Appels API  | `fetch` + hooks         | TanStack Query        | 0 dépendance                 | chargement/erreurs à gérer à la main |
| Formulaires | champs natifs contrôlés | React Hook Form + Zod | simple                       | validation répétée à la main         |
| Style       | CSS simple              | Tailwind              | pas d'outil de build en plus | rendu moins soigné sans effort       |
| Routage     | react-router            | aucun (état local)    | URLs réelles, utile pour E2E | 1 dépendance                         |

## 7. Workspace – D7

| Option                       | Pour                                         | Contre                                  |
| ---------------------------- | -------------------------------------------- | --------------------------------------- |
| **npm workspaces** (proposé) | 1 lockfile, 1 `npm ci` en CI, scripts racine | dépendances « remontées » à la racine   |
| 3 dossiers indépendants      | isolation totale                             | 3 installs, 3 lockfiles, CI plus longue |
| pnpm / turborepo             | rapide, strict                               | outil de plus, non demandé              |

## 8. Parallélisation – D9

| Option                                     | Pour                                                           | Contre                                                                                       |
| ------------------------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Séquentiel, seul** (proposé)             | aucun conflit de fusion, contexte unique, plus simple à relire | plus long                                                                                    |
| API et web en parallèle (worktrees + tmux) | gain de temps si les deux sont gros                            | mock du contrat, ports/bases distincts, fusion à relire ; gain faible sur ~11 petites tâches |

## 9. Contrat d'API – D10

| Option                                                     | Pour                                    | Contre                             |
| ---------------------------------------------------------- | --------------------------------------- | ---------------------------------- |
| **OpenAPI + Zod côté API + types web à la main** (proposé) | simple ; OpenAPI sert de doc et de mock | risque de dérive entre les trois   |
| Schémas Zod partagés (package commun)                      | une seule source typée                  | package de plus ; couplage web/api |
| OpenAPI → génération de types (openapi-typescript)         | pas de dérive                           | outil de plus                      |

## 10. TypeScript 7 – D1

| Option                 | Pour                                                                            | Contre                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **TS 7.0.2** (proposé) | dernière version, compilateur natif ; testé : `tsc` 7 compile Drizzle en strict | typescript-eslint bloqué (contourné par Biome) ; compat Vitest/Vite/Biome à vérifier en B2 (non vérifié) |
| TS 6.x                 | compatible avec tout l'écosystème, ESLint utilisable                            | version précédente                                                                                       |

## 11. Concepts IA – D11

CLAUDE.md et spec-driven retenus ; hooks, skills, subagents, Playwright MCP non retenus (voir `DECISIONS.md`, D11). Alternative : activer un hook de formatage Biome après édition (gain : code toujours formaté ; coût : un fichier de config, et la CI le fait déjà).

---

## Mitigations supply chain (valables pour tous les paquets)

- Garder les scripts d'installation bloqués (comportement npm 11) et n'approuver que ceux nécessaires.
- Committer `package-lock.json`, utiliser `npm ci` en CI.
- Lancer `npm audit` en CI (non vérifié encore).
- Limiter les dépendances : un argument de plus pour Hono, `node:sqlite` et `node:crypto`.

## Ma proposition « la plus simple » (si tu valides tout)

Hono · `node:sqlite` + SQL direct · argon2id via `node:crypto` · Biome · TS 7 · fetch + hooks · npm workspaces · séquentiel.

## Variante « CV orienté industrie »

Fastify ou Express · PostgreSQL + Drizzle · argon2 · ESLint + TS 6.x. Plus lourd, plus parlant pour un recruteur.
