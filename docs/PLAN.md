# PLAN – meeting-room-booking-react-fastify (variante CV)

## Architecture

```
meeting-room-booking-react-fastify/
  api/   Fastify + Drizzle + PostgreSQL + Zod, TypeScript   (port API_PORT, défaut 3000)
  web/   React + Vite + TypeScript                           (port 5173, proxy /api -> api)
  e2e/   Playwright (lance api + web via webServer)
  docs/  SPEC, PLAN, TASKS, DECISIONS, ALTERNATIVES, HANDOFF, openapi.yaml
  docker-compose.yml   (postgres:19-alpine)
```

- Un dépôt, **npm workspaces** (`api`, `web`, `e2e`).
- API en couches : `routes/` (HTTP + validation Zod, sans logique métier) → `services/` (règles métier, dont le non-chevauchement en fonction pure) → `db/` (Drizzle, schéma, migrations).
- Non-chevauchement : fonction pure testée **et** contrainte d'exclusion PostgreSQL (`EXCLUDE USING gist` + `btree_gist`) comme filet de sécurité contre les courses ; une violation est convertie en 409 `BOOKING_CONFLICT`.
- Authentification : JWT dans cookie `httpOnly` `SameSite=Lax`, secret `JWT_SECRET` ; mots de passe `argon2id`.
- Web : React, `react-router`, `fetch` + hooks, CSS simple, un dossier par fonctionnalité.
- Isolation par worktree : `API_PORT`, `DATABASE_URL` (une base par worktree) via variables d'environnement.

## Versions (vérifiées le 26/11/2026 par `npm view`, Node 26.13.1, Docker 29.1.3)

| Paquet                                | Version                                       | Remarque                                                                             |
| ------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| Node / npm                            | 26.13.1 / 11.20.0                             | installés                                                                            |
| TypeScript                            | **6.0.3** (vérifié avec Vite, Vitest, ESLint) | TS 7.0.2 existe mais bloque typescript-eslint (D1)                                   |
| React / Vite / plugin-react           | 19.3.1 / 8.3.8 / 6.3.0                        |                                                                                      |
| Vitest                                | 5.1.2                                         | vérifié sous TS 6.0.3                                                                |
| Playwright                            | 1.65.1                                        | `playwright install --with-deps` : accord sudo requis                                |
| Fastify                               | 5.12.8                                        | + `@fastify/cookie` 11.1.5, `@fastify/jwt` 10.2.9, `fastify-type-provider-zod` 7.0.0 |
| Zod                                   | 4.6.7                                         |                                                                                      |
| Drizzle ORM / Kit                     | 0.45.4 / 0.31.11                              | pilote `pg` 8.23.1                                                                   |
| PostgreSQL                            | 19.0 (`19-alpine`)                            | vérifié (conteneur lancé, `select version()`)                                        |
| argon2                                | 0.45.2                                        |                                                                                      |
| ESLint / typescript-eslint / Prettier | 10.15.0 / 8.74.0 / 3.10.1                     |                                                                                      |

## Contraintes

Dépôt privé ; aucun secret versionné (`.env` ignoré, `.env.example`) ; E2E sur comptes de seed ; TypeScript `strict` ; Docker nécessaire pour la base en local.
