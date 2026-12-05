# 0011. Render hosting with CI-gated deploys

- **Status:** Accepted
- **Date:** 2026-12-05
- **Task:** T-D-2, T-D-6
- **SRS:** §9, §10, §18.2

## Context

KeyClashr is one Node process: Express serves the REST API and the built React client, and
Socket.IO holds long-lived WebSocket connections for live rooms (ADR 0002, ADR 0003). Room state
lives in that process's memory (ADR 0007). The database is Neon Postgres (ADR 0004).

We need a public URL for grading and demos (G5), at no cost, set up and maintained by a student
team in a few weeks. A broken `main` must not reach the live site, because the deployed app is
part of the grade and we demo from it.

## Options considered

**Hosting**

1. **Render web service (free tier).** Runs a normal long-lived Node server, so WebSockets work.
   Config as code (`render.yaml` Blueprint), GitHub integration, health checks, rollbacks, HTTPS.
   Cons: free instances sleep after 15 minutes idle (cold start up to about a minute), a single
   instance, no pre-deploy command.
2. **Vercel or Netlify for the client + a separate host for the server.** Serverless functions
   can't hold WebSocket connections, so Socket.IO would need a second host anyway. Two origins
   means CORS and cross-site cookies, which our same-origin session design (NFR-SEC-5) avoids.
3. **Fly.io or Railway.** Good fit technically (long-lived processes, regions), but at the time of
   writing neither has an ongoing free tier for new accounts without a card. Less familiar to the
   team.
4. **Render's own Postgres.** Rejected in ADR 0004: free databases expire after 30 days.

**When `main` deploys**

1. **Auto-deploy on every commit.** Simple, but deploys a commit even if CI fails on it.
2. **Auto-deploy only after CI checks pass** (Render's `autoDeployTrigger: checksPass`). Render
   waits for the GitHub checks on the commit and skips it if any fail.
3. **Deploy hook called from a final CI job on `main`.** Same effect as 2, but needs a
   `RENDER_DEPLOY_HOOK_URL` secret in GitHub and an extra job to maintain. This is the §18.2
   fallback.
4. **Manual deploys.** Safest, but someone has to remember, and `main` and the live site drift.

## Decision

Host on a **single free Render web service in `oregon`** (same region as Neon), defined in
`render.yaml`, and deploy `main` **only after CI checks pass** (`checksPass`). Render's own setting
is available, so the deploy-hook fallback isn't needed.

Supporting choices, all in `render.yaml`:

- Build with `npm ci --include=dev && npm run build`. `NODE_ENV=production` also applies at build
  time, and plain `npm ci` would skip the devDependencies the build needs (TypeScript, Vite,
  Tailwind). This is the one change from §18.2's build command.
- Start with `npm run start:prod`, which runs `prisma migrate deploy` and then the server, since
  the free tier has no pre-deploy step.
- Health check on `/api/v1/health`, which pings the database.
- `DATABASE_URL` (pooled) and `DIRECT_URL` (direct) are `sync: false`: entered in the Render
  dashboard, never committed.

## Consequences

- A commit reaches production only after the same four checks that gate PRs pass on `main`
  (lint-typecheck, test, build, e2e). Deploys start about 3 minutes after a merge.
- No deploy secrets in GitHub. Render's GitHub app is the only link between the two.
- Cold starts: the first visit after 15 idle minutes waits up to about a minute. The client must
  show a loading state (NFR-PERF-6), and we wake the app before demos.
- One instance with in-memory rooms: every deploy or restart drops live rooms (ADR 0007). Don't
  deploy during a demo.
- Migrations run on every start. They must be safe to re-run (Prisma's are) and additive, so that
  rolling back the code still works with the newer schema.
- Installing devDependencies makes the build a bit slower, but only compiled output runs.
- Rollback, password rotation and seeding are documented in [`docs/deployment.md`](../deployment.md).
- Revisit if we need more than one instance (that would need Redis or similar for room state and
  the Socket.IO adapter) or if cold starts hurt the demo.
