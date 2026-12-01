# Local setup

> **Status:** scaffold + database (T-F-1, T-F-4). The full step-by-step guide for Windows, macOS
> and Linux, including troubleshooting, is part of T-C-6.

## Prerequisites

- **Node.js 22** (see `.nvmrc`). With nvm: `nvm install && nvm use`.
- npm (bundled with Node).
- **Docker** with Compose, for the local Postgres. Alternative: a free personal Neon database
  (paste its pooled URL into `DATABASE_URL` and its direct URL into `DIRECT_URL` in `.env`).

## Quick start (what works today)

```sh
nvm use
npm install               # also generates the Prisma client
cp .env.example .env
docker compose up -d db   # Postgres 16 on localhost:5432
npm run db:deploy         # apply migrations
npm run db:seed           # load the passages (safe to re-run)
npm run dev               # server on http://localhost:3000
```

Check it: `curl http://localhost:3000/api/v1/health` → `{"status":"ok"}`. With the database
stopped it returns 503.

## Database

| Task                         | Command                                                       |
| ---------------------------- | ------------------------------------------------------------- |
| Start / stop Postgres        | `docker compose up -d db` / `docker compose down`             |
| Wipe local data              | `docker compose down -v`                                      |
| Apply committed migrations   | `npm run db:deploy`                                           |
| Change the schema            | edit `server/prisma/schema.prisma`, then `npm run db:migrate` |
| Reset the DB and re-seed     | `npm run db:reset` (deletes all local data)                   |
| Regenerate the Prisma client | `npm run db:generate -w @keyclashr/server`                    |

- Prisma 7 reads the connection URL from `server/prisma.config.ts` (`DIRECT_URL`), not from the
  schema file. The app connects with `DATABASE_URL` through the `pg` driver adapter.
- The generated client lives in `server/src/generated/` and is git-ignored. It is regenerated on
  `npm install` and `npm run build`.
- Passages are in `server/prisma/seed-data/passages.json`. The seed validates every entry against
  the §7.6 rules and stops with a list of problems if any fail. A unit test checks the same file.
- `npm run test` includes integration tests that need the database running and migrated.
  They are skipped when no `.env` / `DATABASE_URL` is present.

## Scripts

| Script                                                      | What it does                                                             |
| ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| `npm run dev`                                               | Server (`tsx watch`) and, once it exists, the Vite client together       |
| `npm run build`                                             | Builds `shared` → `server` → `client`                                    |
| `npm run start:prod`                                        | Runs migrations, then `node server/dist/index.js`                        |
| `npm run lint`                                              | ESLint over the whole repo                                               |
| `npm run typecheck`                                         | `tsc` for every workspace                                                |
| `npm run format` / `format:check`                           | Prettier write / check                                                   |
| `npm run test`                                              | Vitest across all workspaces (`npm run test -- --coverage` for coverage) |
| `npm run test:e2e`                                          | Playwright (added in T-D-3)                                              |
| `npm run db:migrate` / `db:deploy` / `db:seed` / `db:reset` | Prisma migrations and seed (see [Database](#database))                   |

## How `shared` is resolved

`shared/package.json` exports a custom condition, `@keyclashr/source`, that points at
`shared/src/index.ts`. Typecheck, Vitest and `npm run dev` (tsx) use it, so changes in `shared/`
show up immediately without a rebuild. The production build ignores the condition and compiles
against `shared/dist`, which is why `npm run build` builds `shared` first.

## Pinned versions

Exact versions are locked in `package-lock.json`. Recorded at scaffold time (2026-11-23):

| Package                   | Version         | Notes                                                                          |
| ------------------------- | --------------- | ------------------------------------------------------------------------------ |
| Node.js                   | 22.x            | `.nvmrc`, `engines`                                                            |
| typescript                | 6.0.3           | TS 7 is out, but `typescript-eslint` 8 only supports TypeScript `<6.1`         |
| eslint                    | 9.39.5          | ESLint 10 is out, but `eslint-plugin-jsx-a11y` 6.10 only supports ESLint `<=9` |
| typescript-eslint         | 8.74.0          |                                                                                |
| eslint-plugin-jsx-a11y    | 6.10.2          |                                                                                |
| eslint-plugin-react-hooks | 7.1.1           |                                                                                |
| prettier                  | 3.10.1          |                                                                                |
| vitest (+ coverage-v8)    | 5.1.1           |                                                                                |
| zod                       | 4.6.7           |                                                                                |
| express                   | 5.3.0           |                                                                                |
| helmet                    | 8.3.0           |                                                                                |
| express-rate-limit        | 8.7.5           |                                                                                |
| pino / pino-http          | 10.4.0 / 11.0.0 |                                                                                |
| supertest                 | 7.3.2           |                                                                                |
| tsx                       | 4.23.15         |                                                                                |
| prisma / @prisma/client   | 7.10.1          | npm's `latest` tag points at an 8.0 release candidate; 7.x is the stable line  |
| @prisma/adapter-pg (+ pg) | 7.10.1 (8.23.1) | Prisma 7 requires a driver adapter                                             |
| Postgres (Docker image)   | 16-alpine       | Same major version as CI (§18.1)                                               |

Client and Playwright versions are added by T-F-5 and T-D-3.
