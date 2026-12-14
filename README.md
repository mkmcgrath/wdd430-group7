# KeyClashr

[![CI](https://github.com/mkmcgrath/wdd430-group7/actions/workflows/ci.yml/badge.svg)](https://github.com/mkmcgrath/wdd430-group7/actions/workflows/ci.yml)

**Real-time 1v1 typing races in the browser.** Create a room, send the link to a friend, ready up,
and race to type the same passage while you watch each other's progress live. Afterwards you both
get WPM, accuracy, placement and a WPM-over-time chart of the race. Practise solo any time, and
create an account to save your races and track your improvement on a personal stats dashboard.

**Live demo: https://keyclashr.onrender.com**

> Free hosting: if nobody has used the site for a while, the first visit can take up to a minute
> while the server wakes up.

![A finished duel: placement, WPM and accuracy for both players, and the WPM-over-time chart](docs/images/duel-results.png)

## Features

- **Live 1v1 races** over WebSockets: private room codes and invite links, lobby with ready
  toggles, synchronised 3-second countdown, live opponent progress bar and WPM.
- **Fair results:** the server timestamps finishes, validates every progress update
  (bounds, monotonic counters, a 250 WPM plausibility cap) and computes WPM, accuracy and
  placement itself.
- **Disconnects handled:** a dropped player keeps their seat for 15 seconds and can reload or
  reconnect mid-race; after that they forfeit and the other player can finish.
- **Rematch** in the same room with a new passage.
- **Solo practice** with instant restart, next passage and results.
- **Guest play** with just a nickname, or an **account** (username/email + password) to save races.
- **Saved race pages** (`/races/:id`) you can share, with both players' WPM-over-time chart.
- **Stats dashboard** for registered users: best and average WPM, accuracy, win/loss record, WPM
  trend with a rolling average, accuracy and outcome charts, filterable by date range and mode,
  plus paginated race history.
- **Accessible:** WCAG 2.1 AA, full keyboard play, screen-reader announcements for countdown and
  results, and a data table alternative for every chart.
- **Fast:** Lighthouse 98–99 performance and 100 accessibility on the live site (mobile).

| Stats dashboard                                                                        | Live race                                                             |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Stats page with summary cards, WPM trend and accuracy charts](docs/images/stats.png) | ![Two players mid-race with live progress bars](docs/images/race.png) |

## Tech stack

|             |                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Client**  | React 19, Vite, TypeScript (strict), React Router, Tailwind CSS 4, Zustand (race state), TanStack Query (server data), Recharts, socket.io-client |
| **Server**  | Node 22, Express 5, Socket.IO 4, Prisma 7, PostgreSQL 16, Zod, bcryptjs, helmet, pino                                                             |
| **Shared**  | `shared/` workspace: Zod schemas (types inferred), socket event types, scoring formulas, constants                                                |
| **Testing** | Vitest + Testing Library + supertest (unit and integration, real Postgres), Playwright (end-to-end)                                               |
| **DevOps**  | GitHub Actions (lint, typecheck, test with coverage, build, E2E), Render (deploys only after CI passes), Neon Postgres                            |

How it fits together: [`docs/system.md`](docs/system.md).

## Quick start

Needs **Node 22** (at least 22.22.0 within the 22.x release line), **npm** and **Docker with Compose v2**.
See [`docs/setup.md`](docs/setup.md) for Node installation, the hosted database option, and troubleshooting.

```sh
git clone https://github.com/mkmcgrath/wdd430-group7.git
cd wdd430-group7
node --version            # v22.22.0 or a later v22 release
npm install
cp .env.example .env      # defaults work with the Docker database
docker compose up -d --wait db # start Postgres 16 and wait for its health check
npm run db:deploy         # create the tables
npm run db:seed           # load the passages
npm run dev               # open http://localhost:5173
```

To race yourself locally, open the app in a normal window and a private window, create a race in
one and paste the invite link into the other.

## Scripts

Run from the repo root.

| Script                            | What it does                                                            |
| --------------------------------- | ----------------------------------------------------------------------- |
| `npm run dev`                     | Client (Vite, http://localhost:5173) and server (:3000) with hot reload |
| `npm run build`                   | Production build: `shared` → `server` → `client`                        |
| `npm run start:prod`              | Apply migrations, then serve the built app on :3000                     |
| `npm run lint`                    | ESLint (typescript-eslint strict, jsx-a11y, react-hooks)                |
| `npm run typecheck`               | `tsc` for every workspace                                               |
| `npm run format` / `format:check` | Prettier write / check                                                  |
| `npm run test`                    | Vitest across all workspaces (add `-- --coverage` for coverage)         |
| `npm run test:e2e`                | Playwright against the production build (run `npm run build` first)     |
| `npm run db:deploy`               | Apply committed migrations                                              |
| `npm run db:migrate`              | Create a new migration after editing `schema.prisma`                    |
| `npm run db:seed`                 | Load or update the passages (safe to re-run)                            |
| `npm run db:reset`                | Drop all local data, re-migrate and re-seed                             |

## Deployment

`main` deploys automatically to one Render web service (Node, free tier) backed by Neon Postgres,
but **only after all CI checks pass** on that commit. `main` is protected: changes go through
pull requests, and the four checks (`lint-typecheck`, `test`, `build`, `e2e`) must be green.

- Health check: https://keyclashr.onrender.com/api/v1/health → `{"status":"ok"}`
- Config: [`render.yaml`](render.yaml), [`.github/workflows/ci.yml`](.github/workflows/ci.yml)
- Setup from scratch, environment variables, seeding, rollback and secret rotation:
  [`docs/deployment.md`](docs/deployment.md)

## Documentation

| Doc                                                                                    | What's in it                                                                                     |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [`docs/setup.md`](docs/setup.md)                                                       | Local setup for Windows, macOS and Linux, env vars, troubleshooting, tests                       |
| [`docs/system.md`](docs/system.md)                                                     | Architecture, request and realtime flows (sequence diagrams), room state machine, infrastructure |
| [`docs/api.md`](docs/api.md)                                                           | Every REST endpoint and Socket.IO event, with auth rules and examples                            |
| [`docs/data-model.md`](docs/data-model.md)                                             | ERD, tables, validation and constraints                                                          |
| [`docs/deployment.md`](docs/deployment.md)                                             | Render + Neon, CI/CD pipeline, rollback, secret rotation                                         |
| [`docs/realtime.md`](docs/realtime.md), [`docs/room-machine.md`](docs/room-machine.md) | Socket server and room state machine internals                                                   |
| [`docs/adrs/`](docs/adrs/)                                                             | 13 architecture decision records (why Socket.IO, Neon, Zustand, Tailwind, …)                     |
| [`docs/requirements.md`](docs/requirements.md)                                         | The full specification (source of truth)                                                         |

## Team

WDD 430, group 7: Matthew McGrath, Luke Lucas and Bryson Webb.
