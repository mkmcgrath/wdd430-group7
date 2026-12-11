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

## Live race progress

T-A-4 wires room creation, joining, readiness and socket ownership. T-A-5 adds
`race:progress`: payload parsing, position bounds, non-decreasing keystroke
counters and the shared WPM plausibility limit with latency tolerance. Position
cannot exceed the number of correct keystrokes. Accepted
backspacing remains valid. Implausible updates are ignored and logged; five or
more failures flag the participant in logs without changing gameplay. Counts
survive reconnects and reset for a new round.

Accepted updates are broadcast with the owning seat ID and server-computed WPM.
The machine records a sample every `SAMPLE_INTERVAL_MS`, including during a
disconnect grace period. Finished/forfeited participants stop accumulating samples.
Due sample deadlines run before new progress, so delayed callbacks use the last
accepted position rather than future input. Terminal samples replace a periodic
sample at the same timestamp. Storage reserves space for the terminal sample
under `MAX_WPM_SAMPLES`. Sampling does not broadcast full snapshots or extend idle
lifetimes. Finishes and time caps produce the existing placement/results rules.

To support FR-RACE-6, a finished seat in a racing `room:state` snapshot has
`progress[seatId].finishStats` with `accuracy` and `durationMs` alongside its
final `wpm`. The same fields are available on seat reclaim while the opponent is
still racing. The client can show these stats immediately and use the final
`results` snapshot for placement. This is an additive shared contract change
for review against §14.1.

## Disconnects and rematches (T-A-6)

A disconnected seat stays reserved until its grace deadline. Reclaiming it
with the seat token cancels grace and replaces the old socket binding. During
a race, the join acknowledgement also carries the seat's optional
`resumeProgress` with its last accepted position and keystroke counters. The
client restores the correct prefix of the current word from that baseline.
The counters are sent only to the reclaiming socket. This addition to the join
acknowledgement supports FR-DC-2 and extends the contract in §14.1.

Grace expiry frees the seat. During racing it marks an unfinished participant
as forfeited and the opponent can keep typing. Two forfeits close the room and
skip the completion hook. The room also closes without saving if both seats
expire during the race, even if one player already finished. A disconnected
finisher can reclaim their seat and get their result if the opponent forfeits
first. A departure during results returns the room to waiting if a seat is
freed. If a seat was already freed before results, the room shows the result
until a new player uses the invite and fills that seat in a fresh lobby.

The first `race:rematch` request updates the results snapshot. The second
starts a countdown after selecting a passage that excludes the last passage.
The server checks that both seats and the same results round are still current
after the lookup. If selection fails, the second player can retry.

`RoomManagerOptions.onCompleted` receives the
completed race once for a registered duel, including retained identities, raw
counters, samples and placement. Guest-only and abandoned races are not passed to
this hook. Results are immediately available with `raceId: null`; persistence
failures are logged without blocking them.

## Verification

Run `npm test` for all tests, or focus on the new server and auth tests:

```sh
npm test -- --project server server/src/realtime/server.test.ts server/src/auth/session.test.ts
```

The realtime tests use real Socket.IO clients and an ephemeral localhost port.
They cover room entry, progress relay, countdowns, seat reclaim, forfeit,
abandonment and rematch. Separate timer tests wait for grace expiry and the race cap
without sending another socket command. The saved duel test uses a real session
cookie and checks the same race ID on both clients and the two participant rows
in Postgres. It requires a migrated, seeded test database via `DATABASE_URL`
and is skipped when that variable is unset.

Implementation references: [Socket.IO server API](https://socket.io/docs/v4/server-api/),
[typed contracts](https://socket.io/docs/v4/typescript/), and
[handshake middleware](https://socket.io/docs/v4/middlewares/).
