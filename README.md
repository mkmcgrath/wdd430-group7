# KeyClashr

[![CI](https://github.com/mkmcgrath/wdd430-group7/actions/workflows/ci.yml/badge.svg)](https://github.com/mkmcgrath/wdd430-group7/actions/workflows/ci.yml)

A real-time 1v1 typing race app: React + TypeScript + Express + Socket.IO + Prisma/Postgres.

**Live demo:** https://keyclashr.onrender.com (free hosting: the first visit after a quiet spell
can take up to a minute to wake the server)

> **Status:** in development (WDD 430, group 7). The full README (features, screenshots, scripts)
> comes with T-C-6.

## Quick start

See [`docs/setup.md`](docs/setup.md). In short, with Node 22 and Docker:

```sh
nvm use
npm install
cp .env.example .env
docker compose up -d db
npm run db:deploy && npm run db:seed
npm run dev               # http://localhost:5173
```

## Deployment

`main` deploys automatically to one Render web service (Node, free tier) backed by Neon Postgres,
but **only after CI passes** on that commit. Config is in [`render.yaml`](render.yaml) and
[`.github/workflows/ci.yml`](.github/workflows/ci.yml).

- Health check: https://keyclashr.onrender.com/api/v1/health → `{"status":"ok"}`
- Setup from scratch, environment variables, seeding, rollback and secret rotation:
  [`docs/deployment.md`](docs/deployment.md)
- Why: [ADR 0011](docs/adrs/0011-render-hosting-ci-gated-deploys.md)

## Docs

- [`docs/requirements.md`](docs/requirements.md): the spec (source of truth)
- [`docs/setup.md`](docs/setup.md): local setup and tests
- [`docs/deployment.md`](docs/deployment.md): Render + Neon, CI/CD pipeline
- [`docs/room-machine.md`](docs/room-machine.md): room state machine
- [`docs/adrs/`](docs/adrs/): architecture decision records
