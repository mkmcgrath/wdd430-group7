# 0007. In-memory room state on a single instance

- **Status:** Accepted
- **Date:** 2026-11-21 (agreed in the SRS v1.0 baseline; written up 2026-12-14)
- **Task:** T-A-3, T-A-4, T-A-6
- **SRS:** §8.1, §16.5

## Context

A room's state (seats, ready flags, phase, timers, progress several times a second) changes
constantly and only matters while the room is open; the only lasting output is the completed
race. Writing every progress update to a database would be slow and pointless. We run on one free
Render instance, and the team has no time to operate extra infrastructure.

## Options considered

1. **A `Map<code, Room>` in the Node process:** fastest possible reads and writes, no extra
   service, and timers live next to the data. Lost on restart, and limits us to one instance.
2. **Redis for room state (+ the Socket.IO Redis adapter):** survives restarts and allows several
   instances, but adds a paid or limited service, network hops on the hot path, and distributed
   timer problems (which instance fires the countdown?).
3. **Postgres for room state:** durable, but far too slow and chatty for per-keystroke updates.

## Decision

Option 1. `RoomManager` keeps rooms, seat tokens, socket bindings and timers in memory; the phase
logic is the pure `roomMachine.transition()`. Only completed duels (with at least one registered
player) and saved practice runs reach Postgres. Limits keep memory bounded: at most 500 rooms
(`SERVER_BUSY` after that), empty rooms close after 60 s, idle rooms after 10 min.

## Consequences

- A deploy or crash drops every live room; players in a race see the connection fail and have to
  start a new room. Saved races are unaffected. We deploy rarely and outside test sessions, and
  `docs/deployment.md` says so.
- We must run exactly **one** instance. The in-memory rate limiters (ADR 0005) rely on that too.
- No external service, no extra latency, and the room logic is easy to unit-test.
- Revisit if we ever need zero-downtime deploys or more than one instance: move rooms to Redis
  with the Socket.IO Redis adapter and sticky sessions.
