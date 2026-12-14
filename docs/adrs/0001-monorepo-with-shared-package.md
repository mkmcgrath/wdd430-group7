# 0001. Monorepo with npm workspaces and a `shared` package

- **Status:** Accepted
- **Date:** 2026-11-21 (agreed in the SRS v1.0 baseline; written up 2026-12-14)
- **Task:** T-F-1, T-F-2
- **SRS:** §10, §11

## Context

The client and the server must agree on a lot: REST request and response shapes, Socket.IO event
payloads, error codes, the WPM and accuracy formulas, and gameplay constants such as the
countdown, time cap and plausibility limit. If those are copied into two codebases they drift,
and a drift in a realtime contract only shows up at runtime, in the middle of a race. Three people
work in parallel on different tracks, and we also lean on AI coding agents, which happily invent
a "close enough" type when the real one isn't easy to find.

## Options considered

1. **One repo, npm workspaces (`shared`, `server`, `client`, `e2e`):** one install, one CI run,
   one PR can change a contract and both sides of it. Needs a little build wiring for `shared`.
2. **Separate client and server repos, with a published types package:** clean boundaries, but
   every contract change is a publish + version bump + two PRs. Far too slow for a 4-week project.
3. **Separate repos, duplicated types:** no tooling, but exactly the drift we want to avoid.
4. **Turborepo / Nx:** caching and task graphs we don't need at this size, plus another tool to learn.

## Decision

Option 1. `shared/` holds the constants (`constants.ts`), the scoring formulas (`scoring.ts`), the
Zod schemas for every DTO and socket payload (types are inferred from them), `ErrorCode`,
`Result<T>`, `Paginated<T>`, and the typed socket event maps. Client and server import from
`@keyclashr/shared`; redefining a contract type anywhere else is against the agent rules (§0.1).

`shared/package.json` exports a custom `@keyclashr/source` condition that points at the `.ts`
source, so typecheck, Vitest and `npm run dev` see changes instantly without a rebuild. The
production build ignores it and compiles against `shared/dist` (see `docs/setup.md`).

## Consequences

- A contract change is one PR, and the compiler finds every place that has to follow it. The
  server parses inputs and the client parses responses with the **same** schema.
- The scoring formulas run identically on both sides, so the live WPM a player sees matches the
  server's final number.
- `npm run build` must build `shared` first (the workspace order handles it), and Vite tree-shakes
  `shared` (`"sideEffects": false`) so the server-only schemas don't bloat the client.
- Everyone works in one repo, so branch protection and CI cover everything, and merge conflicts
  are more likely in shared files. We keep PRs to one task each to limit that.
