<!-- Title: Conventional Commit style with the task ID, e.g. "feat(T-A-4): socket server". See §21. -->

## Task and requirements

- Task ID(s): <!-- e.g. T-A-4 -->
- Requirement IDs: <!-- e.g. FR-RACE-4, NFR-PERF-2 -->

## What changed and why

<!-- A short summary. Link the SRS sections this follows. -->

## How it was tested

<!-- Unit / integration / E2E tests added, manual steps, commands run. -->

## Screenshots

<!-- Required for UI changes. Delete this section otherwise. -->

## Checklist (§21.1 Definition of Done)

- [ ] Strict types: no `any`, no `@ts-ignore`, no non-null `!`; lint and typecheck clean
- [ ] Tests added or updated, and passing
- [ ] UI: loading, empty and error states handled
- [ ] UI: keyboard and screen-reader basics checked, axe clean
- [ ] Docs updated (`docs/*`, README, `.env.example`) if behaviour, API, env or schema changed
- [ ] Shared contract changes (`shared/`, Prisma schema, API/event shapes) announced in team chat
