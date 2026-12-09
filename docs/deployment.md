# Deployment

> **Owner:** the CI/CD owner (§18.0), currently mkmcgrath. Agree changes to `render.yaml`,
> `.github/workflows/**` or the Render/Neon settings with them first.

KeyClashr runs as **one Render web service** (Express serves the API, Socket.IO and the built
React client) backed by a **Neon Postgres** database. `main` deploys automatically, but only
after CI passes on that commit.

- **Live app:** https://keyclashr.onrender.com
- **Health check:** https://keyclashr.onrender.com/api/v1/health → `{"status":"ok"}` (it pings
  the database, so `ok` also means Render can reach Neon; 503 means it can't)
- **CI runs:** https://github.com/mkmcgrath/wdd430-group7/actions/workflows/ci.yml
- **Config in the repo:** [`render.yaml`](../render.yaml) (Render Blueprint),
  [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) (CI)
- **Why it's set up this way:** [ADR 0011](adrs/0011-render-hosting-ci-gated-deploys.md)

## Pipeline

```mermaid
flowchart LR
  PR[Pull request] --> CI1[CI: lint-typecheck, test, build, e2e]
  CI1 -->|all 4 green| M[Squash-merge to main]
  M --> CI2[CI runs again on main]
  CI2 -->|checks pass| B[Render build]
  B --> S[Start: migrate, then server]
  S -->|/api/v1/health OK| L[Live]
```

1. Every pull request runs the four CI jobs below. Branch protection on `main` requires all four
   to pass, applies to admins too, and blocks direct pushes, force-pushes and deletion. No review
   approvals are required (team decision, §18.1).
2. After a squash-merge, CI runs again on the new `main` commit.
3. Render waits for those checks (`autoDeployTrigger: checksPass` in `render.yaml`). If they
   pass, it builds and starts the new version. If any fails, that commit is never deployed.
4. Render switches traffic only once the new instance answers `GET /api/v1/health`. If it never
   does, the deploy fails and the previous version keeps serving.

**Deploy method (§18.2):** Render's "After CI Checks Pass" auto-deploy. The deploy-hook fallback
(`RENDER_DEPLOY_HOOK_URL` called from a final CI job) is **not** used, so there are no Render
secrets in GitHub.

### CI jobs (§18.1)

| Job              | What it does                                                                                                                                       | Needs            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `lint-typecheck` | `npm ci`, `lint`, `typecheck`, `format:check`                                                                                                      | —                |
| `test`           | Postgres 16 service container, `db:deploy`, `db:seed`, `npm run test -- --coverage`                                                                | —                |
| `build`          | `npm run build` (shared → server → client)                                                                                                         | `lint-typecheck` |
| `e2e`            | Postgres service, migrate, seed, build, install Chromium, `npm run test:e2e` against the production build. The HTML report is uploaded on failure. | `build`          |

CI uses its own throwaway Postgres container, never Neon. A whole run takes about 2–3 minutes.

## Render service

Defined in `render.yaml`:

| Setting      | Value                                                                            |
| ------------ | -------------------------------------------------------------------------------- |
| Type, plan   | Web service, Node, **free**                                                      |
| Region       | `oregon` (same as Neon, AWS us-west-2)                                           |
| Branch       | `main`                                                                           |
| Build        | `npm ci --include=dev && npm run build`                                          |
| Start        | `npm run start:prod` (`prisma migrate deploy`, then `node server/dist/index.js`) |
| Health check | `/api/v1/health`                                                                 |
| Auto-deploy  | `checksPass` (after CI checks pass)                                              |
| Node         | 22, from `.nvmrc`                                                                |

**Change from §18.2's build command.** The spec says `npm ci && npm run build`. Render applies
`NODE_ENV=production` at build time as well, and then `npm ci` skips devDependencies. The build
needs TypeScript, Vite and Tailwind, which are devDependencies, so the build would fail with
`tsc: not found`. `--include=dev` fixes that. Only the compiled `server/dist` and `client/dist`
run in production.

**Migrations run at start-up**, because free-tier Render has no pre-deploy command.
`prisma migrate deploy` is a no-op when there's nothing new to apply.

### Environment variables

| Name           | Where it's set            | Value                                                              |
| -------------- | ------------------------- | ------------------------------------------------------------------ |
| `NODE_ENV`     | `render.yaml`             | `production`                                                       |
| `LOG_LEVEL`    | `render.yaml`             | `info`                                                             |
| `DATABASE_URL` | Render dashboard (secret) | Neon **pooled** string (host contains `-pooler`). Used by the app. |
| `DIRECT_URL`   | Render dashboard (secret) | Neon **direct** string (no `-pooler`). Used by migrations.         |
| `PORT`         | Render, automatically     | Don't set it.                                                      |

The two database URLs are `sync: false` in `render.yaml`: Render asks for them when the Blueprint
is created and they never appear in the repo. The test-only timing overrides
(`RACE_COUNTDOWN_MS` and friends, §18.3) must **not** be set in production.

To view or change them: Render dashboard → `keyclashr` → **Environment**. Saving offers
"Save, rebuild, and deploy", which is what you want after changing a value.

## Neon database

- Project on Postgres 16, region **AWS us-west-2 (Oregon)**, database `neondb`.
- Migrated (`20261128000000_init`) and seeded with 74 passages on 2026-12-05.
- Neon shows both strings under **Connect**: with **Connection pooling** on you get the pooled
  string (`DATABASE_URL`), with it off the direct one (`DIRECT_URL`).
- Free-tier Neon suspends the compute when idle. The first query after that takes a moment
  longer; nothing to do about it.

## Setting it up from scratch

Only needed if the service or database is lost. Takes about 15 minutes.

1. **Neon:** sign in at https://neon.tech → New project → Postgres 16, region AWS US West 2
   (Oregon). Copy the pooled and direct connection strings (see above).
2. **Migrate and seed** from your machine (see [Seeding production](#seeding-production)).
3. **Render:** sign in at https://render.com with GitHub → **New** → **Blueprint** → connect
   `mkmcgrath/wdd430-group7`, branch **`main`** (the Blueprint reads `render.yaml` from that
   branch) → paste `DATABASE_URL` and `DIRECT_URL` when asked → **Apply**.
4. Wait for the first deploy (a few minutes), then open `/api/v1/health` on the new URL.
5. If the URL changed, update this file and the README.

## Seeding production

The seed is idempotent, so running it again is safe. It has already been run once. Run it again
only when `server/prisma/seed-data/passages.json` changes.

From the repo root, with the **direct** Neon string:

```sh
# The leading space keeps the line out of bash history (with HISTCONTROL=ignorespace/ignoreboth).
 export DIRECT_URL='postgresql://...'   # single quotes: the URL contains '&'
npm run db:deploy    # applies any pending migrations (normally a deploy already did this)
npm run db:seed
unset DIRECT_URL
```

A shell variable wins over the same name in your local `.env`, so this targets Neon even with a
local `.env` present. If Prisma complains about `channel_binding`, remove `&channel_binding=require`
from the URL.

Never paste the connection strings into chat, issues, PRs or commits.

## Rollback

**Preferred: revert on `main`.** Open a PR with `git revert <bad-commit-sha>`, let CI pass, and
squash-merge. Render then deploys the revert like any other commit, and `main` matches what's
live.

**Fast: Render rollback.** Render dashboard → `keyclashr` → **Events** (or **Deploys**) → pick the
last good deploy → **Rollback**. Then revert the bad commit on `main` anyway, otherwise the next
deploy brings it back. A manual rollback can turn auto-deploy off: check **Settings** → **Build &
Deploy** → Auto-Deploy is "After CI Checks Pass" again once `main` is fixed.

**Migrations don't roll back.** `prisma migrate deploy` only moves forward, so rolling back the code
leaves the newer schema in place. Keep migrations additive (add columns and tables; drop things in
a later release) so the previous version still runs against the new schema. To undo a schema change,
write a new migration.

Any deploy or rollback restarts the server, which drops in-progress rooms (room state is in memory,
§8). Don't deploy during a demo.

## Rotating the database password

Do this if a connection string leaks, or when a team member with access leaves.

1. Neon console → the project → **Roles** → `neondb_owner` → **Reset password**.
2. Copy the new pooled and direct strings from **Connect**.
3. Render → `keyclashr` → **Environment** → update **both** `DATABASE_URL` and `DIRECT_URL` →
   **Save, rebuild, and deploy**.
4. When the deploy is live, check `/api/v1/health` returns `ok`.
5. Update any local copy of the strings (e.g. a git-ignored `.env.neon`).

The old password stops working at step 1, so the live app returns 503 until step 3's deploy
finishes (a few minutes). For zero downtime, create a second role instead, switch Render to it,
then delete the old role.

The app has no other secrets: session tokens are random and stored hashed, so there's no signing
key to rotate (§18.3). CI uses no secrets.

## Cold starts (NFR-PERF-6)

Free Render services sleep after 15 minutes without traffic. The next request wakes the service,
which takes up to about a minute; after that it's fast. The client shows a loading state while
it waits.

**Before a demo or grading session**, open https://keyclashr.onrender.com/api/v1/health and wait for
`{"status":"ok"}`.

## Troubleshooting

| Symptom                                                           | Likely cause and fix                                                                                                    |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| New commit on `main` isn't deploying                              | CI on that commit failed or is still running. Check the Actions tab. Also check Auto-Deploy is still on (see Rollback). |
| Build fails with `tsc: not found` or `vite: not found`            | The build command lost `--include=dev`. See the build command note above.                                               |
| Deploy fails during start with `P1001` / can't reach the database | `DIRECT_URL` is wrong or missing in Render, or the Neon project is suspended or over quota.                             |
| `/api/v1/health` returns 503                                      | The app can't reach Neon with `DATABASE_URL`. Check it's the pooled string and the password is current.                 |
| First request takes ~1 minute                                     | Cold start. Expected on the free tier.                                                                                  |
| Live rooms vanished                                               | A deploy or restart happened. Expected (in-memory room state).                                                          |

## T-D-7 Walkthrough Verification

This temporary section is used to verify that a team member other than the CI/CD owner can perform a deployment and rollback using this documentation.

1. Start from an updated main branch and create a documentation-only change.
2. Open a pull request and verify that all four CI checks pass: lint-typecheck, test, build, and e2e.
3. Squash-merge the pull request and record the resulting commit SHA.
4. Wait for the main CI workflow and Render deployment to finish.
5. Verify that the production health endpoint returns `{"status":"ok"}`.
6. Create a new branch from the latest main and revert only the documentation test commit using `git revert <test-commit-sha>`.
7. Open a pull request for the revert and wait for all four CI checks.
8. Squash-merge the revert pull request and verify that Render deploys successfully.
9. Confirm the production health endpoint returns `{"status":"ok"}` again.

Safety notes:

- Only revert the documentation test commit created for this walkthrough.
- Never revert another team member's feature commit.
- Do not perform deployments during a demo.
- Skip database password rotation for this exercise.
