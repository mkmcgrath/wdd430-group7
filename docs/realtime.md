# Realtime server (T-A-4)

`server/src/realtime/server.ts` attaches a typed Socket.IO 4 server to the same
HTTP server as Express at `/socket.io`. Both directions use the contracts from
`@keyclashr/shared`. WebSocket and polling are supported. The Vite proxy already
forwards this path during development; production needs no extra port or CORS
configuration. Browser handshakes must have an Origin matching the Host header.

`index.ts` supplies the Prisma session resolver, passage selector and configured
race timings. Shutdown closes the room manager and Socket.IO before Prisma.
All rooms, socket bindings, seat tokens and timers are held in process memory;
a restart discards active rooms.

## Authentication and validation

`auth/session.ts` reads `kc_session`, validates the 32-byte base64url token shape,
and looks up its SHA-256 hash. Expired sessions are rejected and lazily deleted.
Absent, malformed and unknown cookies connect as guests. Database lookup errors
reject the connection with a generic `connect_error`; they do not silently
change a registered user into a guest. No raw cookie or token is logged.

The handshake middleware populates `SocketData`. Guests need a nickname for a new
seat. Registered users use their session username, ignoring any supplied
nickname. A valid seat token can reclaim its original seat without a nickname.

Create/join/ready payloads are parsed with the shared Zod schemas. Create/join
require an acknowledgement callback and return the shared `Result<JoinedRoom>`.
Malformed requests use `INVALID_PAYLOAD`; unknown/full/in-progress rooms,
duplicate registered seats, and invalid tokens use the errors specified in §14.

Each socket is limited to 20 inbound events per second; excess events are dropped.
Room creation is limited to 10 attempts per minute per IP across connections.
In production, IP extraction trusts one proxy hop, matching Express's Render
configuration. The rightmost forwarded address is used, not an untrusted
leftmost address supplied by a client.

## Room ownership and lifecycle

`RoomManager` generates six-character codes with cryptographic randomness and
retries collisions. It enforces `MAX_ROOMS`. Seat tokens contain 24 random bytes,
are encoded as base64url and are compared using `timingSafeEqual` for equal-length
buffers. Tokens are returned only in their owner's acknowledgement, retained
only in memory and revoked when the seat is freed.

Each socket controls one seat. Reclaiming a seat replaces the old socket binding
and removes the old socket from the broadcast room. Its subsequent leave,
disconnect or ready events cannot affect the reclaimed seat. Registered identity
checks prevent a user from occupying both seats without a valid reclaim token.

The manager dispatches commands to [the pure room machine](room-machine.md), stores
its returned state and executes timer and broadcast effects. Public snapshots
explicitly project the shared schema and exclude internal user IDs and secrets.
Timer descriptors retain the round and deadline so stale callbacks are harmless.
Early callbacks are re-armed until the wall-clock deadline is reached. Each
synchronous command uses one timestamp for deadline checks, transitions and
snapshots; readiness captures a fresh timestamp after asynchronous passage
selection. Join acknowledgements verify that the room and assigned seat still
exist.
A leave frees the seat immediately; a disconnect retains it until grace expires.
A room's closure cancels its timers and removes socket memberships.

Passage selection is deferred until the first ready request and shared by
concurrent requests in the same room. The selected passage is reused if that
countdown is cancelled. A failed lookup emits a generic error and is retryable.
Pending lookups re-check socket ownership, room phase and command revision before
applying readiness. Un-ready commands execute immediately without database I/O.

## Follow-on tasks

This task wires create/join/leave/ready, countdown start, timer execution and seat
reclaim. Login/registration HTTP endpoints remain T-B-1. Progress validation,
relay, periodic samples and completed-race persistence remain T-A-5; rematch
handling remains T-A-6. The existing pure machine already handles terminal race
states when timers fire, with `raceId: null` until persistence is connected.
`RoomManagerOptions.onCompleted` provides the completion hook for T-A-5; the
current production wiring logs that persistence is unconfigured rather than
claiming a race was saved.

## Verification

Run `npm test` for all tests, or focus on the new server and auth tests:

```sh
npm test -- --project server server/src/realtime/server.test.ts server/src/auth/session.test.ts
```

The realtime tests use real Socket.IO clients and an ephemeral localhost port.
They cover both transports, auth, validation, capacity and rate limits, countdown
cancellation, expiration, seat-token ownership, delayed passage lookups and
shutdown. Session tests mock only the database interface.

Implementation references: [Socket.IO server API](https://socket.io/docs/v4/server-api/),
[typed contracts](https://socket.io/docs/v4/typescript/), and
[handshake middleware](https://socket.io/docs/v4/middlewares/).
