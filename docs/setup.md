# Local setup

Get KeyClashr running on your own machine: about 10 minutes on a fresh machine, most of it
downloads. Works on **Windows, macOS and Linux**. If you only want to try the app, use the live
site instead: https://keyclashr.onrender.com.

- [1. Install the prerequisites](#1-install-the-prerequisites)
- [2. Get the code and install](#2-get-the-code-and-install)
- [3. Configure and start the database](#3-configure-and-start-the-database)
- [4. Run the app](#4-run-the-app)
- [5. Check that everything works](#5-check-that-everything-works)
- [Environment variables](#environment-variables)
- [Troubleshooting](#troubleshooting)
- Reference: [Client](#client) · [Database](#database) · [Scripts](#scripts) · [E2E tests](#e2e-tests) · [Pinned versions](#pinned-versions)

## 1. Install the prerequisites

You need **Git** and **Node.js 22** (at least 22.22.0 within the 22.x release line, with npm).
Use **Docker with Compose v2** for local Postgres, or see [Option B](#option-b-a-free-neon-database-no-docker)
for a hosted database.

|             | Windows 10/11                                                                                                                                                                    | macOS                                                                                                               | Linux                                                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Git**     | [git-scm.com](https://git-scm.com/download/win) (defaults are fine)                                                                                                              | `xcode-select --install`, or `brew install git`                                                                     | `sudo apt install git` / `sudo dnf install git` / `sudo pacman -S git`                                                              |
| **Node 22** | [nvm-windows](https://github.com/coreybutler/nvm-windows/releases), then `nvm install 22` and `nvm use 22`. Or the Node 22 LTS installer from [nodejs.org](https://nodejs.org/). | [nvm](https://github.com/nvm-sh/nvm), then `nvm install` in the repo. Or `brew install node@22`.                    | [nvm](https://github.com/nvm-sh/nvm), then `nvm install` in the repo                                                                |
| **Docker**  | [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) (WSL 2 backend). Start it once and wait until it says "running".                                | [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/) (or OrbStack / Colima). Start it once. | [Docker Engine + Compose plugin](https://docs.docker.com/engine/install/). Add yourself to the `docker` group or use `sudo docker`. |

Open a new terminal and check Git:

```sh
git --version
```

**Windows notes:** use **PowerShell** (or Git Bash) for the commands below. Before cloning, run
`git config --global core.autocrlf input` so files keep LF line endings (otherwise
`npm run format:check` and lint flag every file).

## 2. Get the code and install

```sh
git clone https://github.com/mkmcgrath/wdd430-group7.git
cd wdd430-group7
```

- **nvm on macOS/Linux:** run `nvm install` from the repo root to install and select the version in `.nvmrc`.
- **Homebrew on macOS:** after installing `node@22`, run `export PATH="$(brew --prefix node@22)/bin:$PATH"`
  in the terminal where you'll run the project. The formula is [keg-only](https://formulae.brew.sh/formula/node@22).
- **Windows:** if you installed with nvm-windows, make sure `nvm use 22` has selected Node 22.

Once Node 22 is active, install the dependencies:

```sh
node --version            # v22.22.0 or a later v22 release
npm --version
npm install               # all workspaces; also generates the Prisma client
```

## 3. Configure and start the database

### Option A: Docker (recommended)

```sh
docker compose version        # Docker Compose v2
cp .env.example .env          # Windows cmd.exe: copy .env.example .env
docker compose up -d --wait db # start Postgres 16 and wait for its health check
npm run db:deploy             # create the tables (apply the committed migrations)
npm run db:seed               # load the 74 typing passages (safe to re-run)
```

The defaults in `.env.example` already match the Docker database, so there's nothing to edit.

### Option B: a free Neon database (no Docker)

1. Create a free project at [neon.tech](https://neon.tech) (Postgres 16).
2. `cp .env.example .env`, then in `.env` set:
   - `DATABASE_URL` to the **pooled** connection string (host contains `-pooler`),
   - `DIRECT_URL` to the **direct** connection string (no `-pooler`).
     Keep `?sslmode=require` on both.
3. `npm run db:deploy` and `npm run db:seed`.

## 4. Run the app

```sh
npm run dev               # client on http://localhost:5173, API server on :3000
```

Open **http://localhost:5173**. Vite serves the React client with hot reload and proxies `/api`
and `/socket.io` to the Express server on port 3000, so the browser only ever talks to one origin
(same as production). Stop both with **Ctrl+C**.

**Race against yourself:** open http://localhost:5173 in a normal window and in a private/incognito
window (separate cookies), create a race in one and paste the invite link into the other. Two tabs
in the same window also work as two guests, since seat tokens are per tab.

**Preview the production build locally:** after applying the migrations in step 3, stop the dev
server, run `npm run build`, then run `node --env-file=.env server/dist/index.js` from the repo root.
Open http://localhost:3000. Express serves `client/dist` with the SPA fallback, and `--env-file`
loads the local settings from step 3.

## 5. Check that everything works

Once the dev server is running, open a second terminal in the repo root. In Windows PowerShell,
use `curl.exe` for the health check.

```sh
curl --fail --silent --show-error http://localhost:5173/api/v1/health # → {"status":"ok"}
npm run lint
npm run typecheck
npm run test              # Vitest: unit + integration (integration needs the DB from step 3)
```

All four should pass. For the Playwright end-to-end tests see [E2E tests](#e2e-tests).

## Environment variables

Set in `.env` at the repo root (copied from `.env.example`; git-ignored). The server validates
them at startup and lists any missing or invalid ones by name.

| Name                   | Required | Local value                                               | Purpose                                                                                                |
| ---------------------- | -------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`             | yes      | `development`                                             | `development`, `test` or `production`. Production turns on `Secure` cookies and trusts Render's proxy. |
| `PORT`                 | no       | `3000`                                                    | Server port. **Keep 3000 in development**: the Vite proxy points there. Render sets it in production.  |
| `DATABASE_URL`         | yes      | `postgresql://postgres:postgres@localhost:5432/keyclashr` | Connection the app uses at runtime (the **pooled** URL on Neon)                                        |
| `DIRECT_URL`           | yes      | same as `DATABASE_URL`                                    | Used by Prisma migrate and seed (the **direct**, non-pooled URL on Neon)                               |
| `LOG_LEVEL`            | no       | `info`                                                    | pino level: `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`                               |
| `RACE_COUNTDOWN_MS`    | no       | `3000`                                                    | Countdown length. Test override only.                                                                  |
| `RACE_TIME_CAP_MS`     | no       | `180000`                                                  | Race time cap. Test override only.                                                                     |
| `DISCONNECT_GRACE_MS`  | no       | `15000`                                                   | How long a dropped player keeps their seat. Test override only.                                        |
| `ROOM_IDLE_TIMEOUT_MS` | no       | `600000`                                                  | Idle room lifetime. Test override only.                                                                |

There are **no secrets to generate**: session tokens are random and stored only as hashes, so
there's no signing key. Production values are in [`deployment.md`](deployment.md#environment-variables).

## Troubleshooting

| Symptom                                                                                      | Cause and fix                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Cannot connect to the Docker daemon` / `error during connect` / `docker: command not found` | **Docker isn't running.** Start Docker Desktop (Windows/macOS) and wait until it's ready, or `sudo systemctl start docker` (Linux). On Linux, `permission denied … docker.sock` means you're not in the `docker` group: `sudo usermod -aG docker $USER`, then log out and back in.                                                      |
| `Bind for 0.0.0.0:5432 failed: port is already allocated`                                    | **Port 5432 is in use**, usually by a Postgres installed on the machine. Stop it (Windows: Services → postgresql → Stop; macOS: `brew services stop postgresql`; Linux: `sudo systemctl stop postgresql`), or change the left side of `ports` in `docker-compose.yml` to `'5433:5432'` and use `localhost:5433` in both URLs in `.env`. |
| `Port 5173 is in use` or `EADDRINUSE … :3000`                                                | **Port in use**, often an old `npm run dev` still running. Close it, or find the process: macOS/Linux `lsof -i :3000`, Windows `netstat -ano \| findstr :3000` then `taskkill /PID <pid> /F`. Both ports are fixed (the Vite proxy expects 3000).                                                                                       |
| `Cannot find module '…/generated/prisma/…'` or `@prisma/client did not initialize yet`       | **Prisma client not generated** (e.g. `npm install` ran with `--ignore-scripts`, or the schema changed). Run `npm run db:generate -w @keyclashr/server`.                                                                                                                                                                                |
| `Invalid environment configuration: DATABASE_URL is required`                                | No `.env` file, or a variable is missing. `cp .env.example .env` in the **repo root** (not in `server/`).                                                                                                                                                                                                                               |
| `P1001: Can't reach database server at localhost:5432` or health returns 503                 | Check that `docker compose ps` shows `db` as healthy and that both database URLs in `.env` match the running database.                                                                                                                                                                                                                  |
| `The table public.Passage does not exist`                                                    | Migrations weren't applied. Run `npm run db:deploy`, then `npm run db:seed`.                                                                                                                                                                                                                                                            |
| Practice says no passages / 404 from `/passages/random`                                      | The database is empty. `npm run db:seed`.                                                                                                                                                                                                                                                                                               |
| `EBADENGINE` warnings on install                                                             | Check that `node --version` is v22.22.0 or a later v22 release. Follow step 2 to select Node 22.                                                                                                                                                                                                                                        |
| Integration tests are skipped                                                                | No `.env`/`DATABASE_URL`. They need the database from step 3.                                                                                                                                                                                                                                                                           |
| Want a clean slate                                                                           | `docker compose down -v` (deletes local data), then repeat step 3.                                                                                                                                                                                                                                                                      |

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

With the Docker database running, create the separate test database once:

```sh
docker compose exec -T db psql -U postgres -d postgres -c "CREATE DATABASE keyclashr_e2e;"
```

If using Neon, create a separate test database and set `E2E_DATABASE_URL` in your terminal to
its direct connection string with `?sslmode=require`.

```sh
npx playwright install chromium   # once; CI uses --with-deps to add system libraries
npm run build                     # the tests use server/dist and client/dist
npm run test:e2e
```

- `e2e/playwright.config.ts` starts the server itself on port **3100** with `NODE_ENV=test` and
  the short race timings (`RACE_COUNTDOWN_MS=500`, `DISCONNECT_GRACE_MS=2000`,
  `RACE_TIME_CAP_MS=20000`). It migrates and seeds first, so your dev server on :3000 can keep
  running.
- The local default is `keyclashr_e2e` on `localhost:5432`. Set `E2E_DATABASE_URL` to use a
  different test database or Postgres port, and `E2E_PORT` to change the app port.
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
