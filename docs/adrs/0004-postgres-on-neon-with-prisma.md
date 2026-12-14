# 0004. PostgreSQL on Neon + Prisma

- **Status:** Accepted
- **Date:** 2026-11-21 (agreed in the SRS v1.0 baseline; written up 2026-12-14)
- **Task:** T-F-4, T-D-2
- **SRS:** §10, §12, §18.2

## Context

We store users, sessions, passages, races and per-player results. The data is relational: a race
has one passage and one or two participants, a participant may belong to a user, and the stats
page aggregates a user's results by date and mode. A duel must be saved atomically (the race and
both results, or nothing). Hosting must be free for the whole course and beyond the grading
period, and the team must be able to run the same database locally.

## Options considered

1. **PostgreSQL on Neon + Prisma:** relational with transactions, foreign keys and aggregates;
   Neon's free tier doesn't expire and gives both a pooled and a direct connection string. Prisma
   gives typed queries, committed migrations and a seed script. Cold starts after Neon idles add
   a little latency to the first query.
2. **MongoDB Atlas:** free and familiar from the course, but our data is relational and the stats
   queries are aggregates; we'd hand-roll joins and give up foreign-key integrity.
3. **Supabase:** Postgres too, but bundles auth, storage and an API layer we don't want (we're
   graded on our own auth and API), and its free projects pause after a week idle.
4. **Render Postgres (free):** same host as the app, but free databases expire after 30 days,
   which is before the course ends.

## Decision

Option 1. Postgres 16 everywhere: Neon in production, `postgres:16-alpine` in Docker locally and
as a CI service container. Prisma 7 with the `pg` driver adapter: the app connects with the pooled
`DATABASE_URL`, and migrations use the direct `DIRECT_URL` (from `server/prisma.config.ts`).
Migrations are committed and applied with `prisma migrate deploy` on every production start. The
seed upserts passages by a SHA-256 of their text, so it's safe to re-run.

## Consequences

- A duel is one nested `prisma.race.create` (one transaction). Stats use `aggregate`/`groupBy`.
- Integration tests run against a real Postgres in CI, so SQL behaviour is tested, not mocked.
- Neon is in AWS us-west-2 and the Render service in Oregon, to keep query latency low.
- Prisma 7 changed setup a lot (driver adapters, `prisma.config.ts`, generated client in
  `server/src/generated/`); `docs/setup.md` records the versions and gotchas.
- Contributors without Docker can use a free personal Neon database instead.
