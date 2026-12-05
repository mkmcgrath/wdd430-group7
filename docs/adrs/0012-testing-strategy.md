# 0012. Testing strategy: Vitest + Playwright with timing overrides

- **Status:** Accepted
- **Date:** 2026-12-05
- **Task:** T-D-1, T-D-3, T-D-6
- **SRS:** §17, §18.1

## Context

The core of KeyClashr is timing-sensitive and involves two players: a 3-second countdown, a
15-second disconnect grace, a 3-minute race cap, and progress relayed between two browsers in real
time. The scoring and room logic must be right (the server is authoritative, ADR 0006), and the
whole flow must keep working as three people merge into `main` daily under a tight deadline. CI
has to finish quickly enough that people don't skip it.

## Options considered

1. **Unit/integration runner: Vitest vs Jest.** Jest needs extra transforms for ESM and TypeScript
   and a config separate from Vite. Vitest uses the same config and transforms as the Vite client,
   runs TS/ESM natively, and has a Jest-compatible API.
2. **Database in integration tests: real Postgres vs mocks.** Mocked Prisma calls miss real
   constraint, transaction and query behaviour, which is where persistence bugs hide. Real Postgres
   needs Docker locally and a service container in CI.
3. **E2E: Playwright vs Cypress.** Cypress runs one browser per test, so a 1v1 race (two players in
   two separate sessions) is awkward. Playwright gives several isolated browser contexts in one
   test, auto-waiting, traces and an axe integration.
4. **What E2E runs against: dev server vs production build.** The dev server is faster to start but
   hides problems that only exist in production: the built bundle, Express static serving and SPA
   fallback, CSP headers, same-origin Socket.IO.
5. **Timings: real values vs overrides.** With real timings one duel test takes several seconds of
   countdown, and a forfeit test waits 15 seconds of grace. Fake timers don't reach across a real
   browser and server.

## Decision

- **Vitest** for unit and integration tests across `shared`, `server` and `client`, run together
  from the root (`vitest.config.ts` with one project per workspace). Testing Library + jsdom for
  components, Supertest for HTTP, `socket.io-client` for realtime integration tests against an
  in-process server.
- **Real Postgres 16** for server integration tests: Docker Compose locally, a service container
  in CI, migrated and seeded first.
- **Playwright** for E2E (`e2e/` workspace), Chromium only, against the **production build**
  served by Express on its own port (3100) and its own database (`keyclashr_e2e` locally), with
  fixtures for two players (`playerA`, `playerB`) and a fresh one (`newPlayer`). axe scans for the
  accessibility flow (§17.3) are added with the pages they check.
- **Timing overrides via env vars** (`RACE_COUNTDOWN_MS=500`, `DISCONNECT_GRACE_MS=2000`,
  `RACE_TIME_CAP_MS=20000`, §17.3). Defaults live in `shared/src/constants.ts`; the server reads
  the overrides at start-up. Unit tests of pure logic (`roomMachine.transition`, the typing
  reducer) take time as an input instead.
- All four CI jobs (lint-typecheck, test, build, e2e) must pass to merge and to deploy (ADR 0011).
  Coverage is reported in CI but isn't a gate (§17 targets: ≥ 80% for `shared` and `server/src`,
  ≥ 70% for `client/src/features`).

## Consequences

- Fast feedback: the unit suite runs in seconds, and a full CI run takes about 2–3 minutes.
- Everything time-based must read its duration from the shared constants or the env overrides,
  never a hard-coded number, or E2E tests will be slow or flaky.
- `npm run test:e2e` needs a fresh `npm run build` first (the Playwright config refuses to run
  without one) and a running Postgres.
- Running E2E locally needs Docker and a one-time `npx playwright install chromium`.
- Only Chromium is tested. Firefox and Safari are checked by hand before submission.
- CI retries a failed E2E test once and uploads the HTML report and traces, so a flaky test is
  visible rather than silently ignored.
- Revisit coverage gating if coverage drops below the targets near the end.
