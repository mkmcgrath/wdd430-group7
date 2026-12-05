# Local setup

> **Status:** scaffold, database and client skeleton (T-F-1, T-F-4, T-F-5). The full step-by-step
> guide for Windows, macOS and Linux, including troubleshooting, is part of T-C-6.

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
npm run dev               # client on http://localhost:5173, API server on :3000
```

Open http://localhost:5173. Vite serves the React client with hot reload and proxies `/api` and
`/socket.io` to the Express server on port 3000, so the browser only ever talks to one origin
(same as production).

Check the API: `curl http://localhost:5173/api/v1/health` (or port 3000 directly) →
`{"status":"ok"}`. With the database stopped it returns 503.

To try the production build locally: `npm run build`, then `npm run start:prod`, and open
http://localhost:3000. Express serves `client/dist` with the SPA fallback.

## Client

- Source is in `client/src`: `app/` (providers, router, layout, error boundary), `pages/` (one
  file per route; all but Home are lazy-loaded), `components/ui/` (presentational building
  blocks), `lib/` (`apiClient<T>()`, `queryKeys`, `usePageTitle`).
- Call the REST API only through `apiClient(path, { method, body, schema })`. It prefixes
  `/api/v1`, parses the response with the Zod schema you pass, and throws `ApiClientError` (with a
  shared `ErrorCode`, the HTTP status and `details`) on any failure.
- Each page calls `usePageTitle('Stats')` and renders its one `h1` with `<PageHeading>`, which
  moves focus to the heading after client-side navigation (NFR-A11Y-11).
- Client tests run in jsdom with Testing Library and are part of `npm run test`.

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

| Script                                                      | What it does                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| `npm run dev`                                               | Vite client (:5173) and the server (`tsx watch`, :3000) together          |
| `npm run build`                                             | Builds `shared` → `server` → `client`                                     |
| `npm run start:prod`                                        | Runs migrations, then `node server/dist/index.js`                         |
| `npm run lint`                                              | ESLint over the whole repo                                                |
| `npm run typecheck`                                         | `tsc` for every workspace                                                 |
| `npm run format` / `format:check`                           | Prettier write / check                                                    |
| `npm run test`                                              | Vitest across all workspaces (`npm run test -- --coverage` for coverage)  |
| `npm run test:e2e`                                          | Playwright E2E tests against the production build (see [E2E](#e2e-tests)) |
| `npm run db:migrate` / `db:deploy` / `db:seed` / `db:reset` | Prisma migrations and seed (see [Database](#database))                    |

## E2E tests

Playwright tests live in `e2e/tests/` and run against the **production build** served by Express,
not the Vite dev server (§17.3).

```sh
npx playwright install chromium   # once; CI uses --with-deps to add system libraries
npm run build                     # the tests use server/dist and client/dist
npm run test:e2e
```

- `e2e/playwright.config.ts` starts the server itself on port **3100** with `NODE_ENV=test` and
  the short race timings (`RACE_COUNTDOWN_MS=500`, `DISCONNECT_GRACE_MS=2000`,
  `RACE_TIME_CAP_MS=20000`). It migrates and seeds first, so your dev server on :3000 can keep
  running.
- It uses a separate database, `keyclashr_e2e` on the local Postgres, created on the first run.
  Set `E2E_DATABASE_URL` to use another one, and `E2E_PORT` to change the port.
- Locally, an E2E server already listening on :3100 is reused. Rebuild after code changes.
- Multiplayer tests import `test` from `e2e/fixtures/players.ts`. It gives `playerA`, `playerB`
  (separate browser contexts, so separate cookies and sockets) and `newPlayer()` for a third.
- After a run, `npx playwright show-report e2e/playwright-report` opens the HTML report with
  traces and screenshots of failures. In CI it is uploaded as the `playwright-report` artifact
  when the `e2e` job fails.
- `e2e/playwright.config.ts` and the CI workflow belong to the CI/CD owner (§18.0). Agree changes
  with them first.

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

Client packages, recorded 2026-12-04 (T-F-5):

| Package                         | Version         | Notes                                                          |
| ------------------------------- | --------------- | -------------------------------------------------------------- |
| react / react-dom               | 19.3.1          |                                                                |
| react-router                    | 8.5.3           | Declarative (library) mode: `BrowserRouter`, `Routes`          |
| @tanstack/react-query           | 5.108.4         |                                                                |
| vite                            | 8.4.1           | Also used by Vitest                                            |
| @vitejs/plugin-react            | 6.3.1           | Dev only; Vite's React plugin                                  |
| tailwindcss / @tailwindcss/vite | 4.3.5           | v4: no `tailwind.config.js`, CSS entry `@import 'tailwindcss'` |
| @testing-library/react (+ dom)  | 16.3.3 (10.4.2) | Dev only                                                       |
| jsdom                           | 31.0.1          | Dev only; browser environment for client tests                 |

react-router 8 declares `engines.node >= 22.22`. Use a current Node 22 (`nvm install 22`).

E2E packages, recorded 2026-12-05 (T-D-3):

| Package          | Version | Notes                                     |
| ---------------- | ------- | ----------------------------------------- |
| @playwright/test | 1.65.2  | Dev only, `e2e` workspace. Chromium only. |
