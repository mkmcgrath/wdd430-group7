# 0003. Socket.IO for realtime

- **Status:** Accepted
- **Date:** 2026-11-21 (agreed in the SRS v1.0 baseline; written up 2026-12-14)
- **Task:** T-A-4, T-A-5, T-A-7
- **SRS:** §1.2, §14

## Context

A duel needs the server to push updates to two browsers with low latency: seat and ready
changes, a synchronised countdown, each player's progress several times a second, and the final
results. Players on phones and flaky Wi-Fi will drop and reconnect mid-race. Realtime is also one
of the "advanced features" we claim for the rubric.

## Options considered

1. **Socket.IO 4:** WebSocket transport with an HTTP long-polling fallback, automatic reconnection,
   rooms (broadcast to everyone in a race), acknowledgements (request/response over the socket),
   middleware for handshake auth, and TypeScript generics for typed events. Adds a client library and its own
   protocol on top of WebSocket.
2. **Raw WebSocket (`ws`):** smallest and standard, but we'd hand-build reconnection, rooms,
   acks, heartbeats and message routing, all of which Socket.IO already tests.
3. **HTTP polling / Server-Sent Events:** polling adds latency and load for every progress update;
   SSE is server → client only, so progress would still need separate POSTs.
4. **Webhooks:** not applicable. Webhooks are server-to-server HTTP callbacks; browsers can't
   receive them.

## Decision

Option 1. The server is `new Server<ClientToServerEvents, ServerToClientEvents, …, SocketData>`,
and the client gets a `Socket<ServerToClientEvents, ClientToServerEvents>` from one factory, both
typed by `shared/src/socket-events.ts`. Every inbound payload is also Zod-parsed, because types
don't exist at runtime. An `io.use()` middleware reads the session cookie from the handshake, so
logged-in players are recognised without a separate login step. Each room is a Socket.IO room
(`room:<CODE>`); create and join use acks that return `Result<JoinedRoom>`.

## Consequences

- Reconnection is mostly free: the client reconnects on its own and re-sends `room:join` with its
  seat token to reclaim the seat within the 15 s grace period.
- The same cookie authenticates REST and sockets, through one shared session resolver.
- Contract changes are compile errors on both sides (ADR 0001).
- Socket.IO's room membership lives in process memory, which fits our single instance (ADR 0007).
  Several instances would need the Redis adapter and sticky sessions.
- The socket.io-client bundle is loaded only on the room page (and dynamically when creating a
  race from Home), so it doesn't slow the first page load.
