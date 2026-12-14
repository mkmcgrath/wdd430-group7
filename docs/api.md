# API reference

KeyClashr has two interfaces, both on the same origin as the web app:

- a **REST API** under `/api/v1` for accounts, passages, saved races and stats, and
- a **Socket.IO** connection at `/socket.io` for live rooms and races.

Every request and response shape is a Zod schema in `shared/src/schemas` (types are inferred from
it), and the socket events are typed in `shared/src/socket-events.ts`. The server parses every
input with those schemas, and the client parses every response with them, so this page and the
code can't silently drift apart: change the schema and both ends stop compiling.

- [REST conventions](#rest-conventions)
- [REST endpoints](#rest-endpoints)
- [Socket.IO events](#socketio-events)
- [Error codes](#error-codes)

## REST conventions

|                    |                                                                                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Base path**      | `/api/v1` (e.g. `https://keyclashr.onrender.com/api/v1/health`)                                                                                                   |
| **Format**         | JSON. A request with a body must send `Content-Type: application/json`, otherwise `415`. Bodies are capped at 100 KB.                                             |
| **Auth**           | httpOnly cookie `kc_session`, set by register/login. `SameSite=Lax`, `Path=/`, `Max-Age` 30 days, `Secure` in production. There are no API keys or bearer tokens. |
| **Success**        | The resource itself, no envelope, with the right status code.                                                                                                     |
| **Errors**         | Every non-2xx response has the same body (below). `500` never includes a stack trace.                                                                             |
| **Rate limits**    | 300 requests/min/IP for all of `/api`; register and login also 10/min/IP each. Over the limit → `429 RATE_LIMITED`.                                               |
| **Caching**        | Per-user and random responses send `Cache-Control: no-store`.                                                                                                     |
| **Unknown routes** | Any other `/api/*` path → `404 NOT_FOUND` as JSON (never the SPA's HTML).                                                                                         |

**Error body:**

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Use 3-20 letters, numbers or underscores",
    "details": { "field": "username" }
  }
}
```

`details.field` names the first invalid field on `400`, and the taken field on `409`.

**Auth column below:** _Public_ needs nothing; _Session_ reads the cookie if present; _Required_
returns `401 UNAUTHORIZED` without a valid, unexpired session.

### Summary

| Method & path                                      | Auth     | Success                             | Errors             |
| -------------------------------------------------- | -------- | ----------------------------------- | ------------------ |
| [`GET /health`](#get-health)                       | Public   | `200 { status: "ok" }`              | 503                |
| [`POST /auth/register`](#post-authregister)        | Public   | `201 PublicUser` + cookie           | 400, 409, 415, 429 |
| [`POST /auth/login`](#post-authlogin)              | Public   | `200 PublicUser` + cookie           | 400, 401, 415, 429 |
| [`POST /auth/logout`](#post-authlogout)            | Session  | `204` + clears cookie               | —                  |
| [`GET /auth/me`](#get-authme)                      | Required | `200 PublicUser`                    | 401                |
| [`GET /passages/random`](#get-passagesrandom)      | Public   | `200 PassageDTO`                    | 400, 404           |
| [`POST /practice-results`](#post-practice-results) | Required | `201 { raceId }`                    | 400, 401, 404, 415 |
| [`GET /races/:id`](#get-racesid)                   | Public   | `200 RaceDetailDTO`                 | 400, 404           |
| [`GET /me/races`](#get-meraces)                    | Required | `200 Paginated<RaceHistoryItemDTO>` | 400, 401           |
| [`GET /me/stats`](#get-mestats)                    | Required | `200 StatsDTO`                      | 400, 401           |

## REST endpoints

### `GET /health`

Liveness check used by Render. Also runs `SELECT 1` against the database.

```http
GET /api/v1/health
```

```json
200 OK
{ "status": "ok" }
```

If the database doesn't answer: `503` with `{ "error": { "code": "INTERNAL", "message": "Database unavailable" } }`.

### `POST /auth/register`

Creates an account and logs it in.

| Field      | Rules                                                     |
| ---------- | --------------------------------------------------------- |
| `username` | 3–20 letters, digits or `_`. Unique ignoring case.        |
| `email`    | Valid email, ≤ 254 chars. Trimmed and lowercased. Unique. |
| `password` | 8–72 characters.                                          |

```http
POST /api/v1/auth/register
Content-Type: application/json

{ "username": "speedy_kim", "email": "kim@example.com", "password": "correct horse" }
```

```http
201 Created
Set-Cookie: kc_session=…; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax

{ "id": "6f1c2a4e-1b0d-4c8e-9a51-3f0e2d7c9b10", "username": "speedy_kim", "createdAt": "2026-12-01T18:22:10.000Z" }
```

Errors: `400 VALIDATION_ERROR` (with `details.field`), `409 CONFLICT` with
`details.field` = `username` or `email`, `429 RATE_LIMITED`.

### `POST /auth/login`

`identifier` is a username (any case) or an email.

```http
POST /api/v1/auth/login
Content-Type: application/json

{ "identifier": "Speedy_Kim", "password": "correct horse" }
```

```json
200 OK   (+ Set-Cookie: kc_session=…)
{ "id": "6f1c2a4e-1b0d-4c8e-9a51-3f0e2d7c9b10", "username": "speedy_kim", "createdAt": "2026-12-01T18:22:10.000Z" }
```

A wrong username, wrong email and wrong password all get the same `401 UNAUTHORIZED` with the
same message, and take the same time (a bcrypt comparison always runs), so the endpoint doesn't
reveal which accounts exist.

### `POST /auth/logout`

Deletes the session row and clears the cookie. Safe to call when not logged in.

```http
POST /api/v1/auth/logout
```

```
204 No Content
Set-Cookie: kc_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; …
```

### `GET /auth/me`

Returns the logged-in user. The client calls it on load to decide what the header shows; guests
get `401`, which is expected.

```json
200 OK
{ "id": "6f1c2a4e-1b0d-4c8e-9a51-3f0e2d7c9b10", "username": "speedy_kim", "createdAt": "2026-12-01T18:22:10.000Z" }
```

### `GET /passages/random`

A random passage for solo practice. Both query parameters are optional.

| Query        | Rules                                                            |
| ------------ | ---------------------------------------------------------------- |
| `difficulty` | `EASY`, `MEDIUM` or `HARD`                                       |
| `exclude`    | A passage UUID to avoid (the one just typed, for "Next passage") |

`exclude` is a **preference**: if the excluded passage is the only one that matches, it is
returned rather than a `404`.

```http
GET /api/v1/passages/random?difficulty=EASY&exclude=0b6f3c1e-7a3d-4f0e-9c2b-5d8e1a4f6b20
```

```json
200 OK
{
  "id": "3d2e9b4c-8f1a-4e6d-b7c0-2a5f9e1d3c48",
  "text": "The quick brown fox jumps over the lazy dog while the farmer watches from the porch with a cup of tea in his hand",
  "source": "Team-written",
  "difficulty": "EASY",
  "charCount": 113
}
```

Errors: `400` (bad UUID or difficulty), `404 NOT_FOUND` (no passages seeded).

### `POST /practice-results`

Saves a finished solo practice run for the logged-in user. The client sends **raw** values; the
server loads the passage and computes WPM and accuracy itself
([ADR 0006](adrs/0006-server-authoritative-scoring.md)).

| Field             | Rules                                                     |
| ----------------- | --------------------------------------------------------- |
| `passageId`       | UUID of an existing passage                               |
| `durationMs`      | Integer > 0                                               |
| `totalKeystrokes` | Integer ≥ the passage's `charCount`                       |
| `errorKeystrokes` | Integer, ≤ `totalKeystrokes`                              |
| `wpmSamples`      | Up to 600 `{ t, wpm }` points (`t` = seconds since start) |

```http
POST /api/v1/practice-results
Content-Type: application/json
Cookie: kc_session=…

{
  "passageId": "3d2e9b4c-8f1a-4e6d-b7c0-2a5f9e1d3c48",
  "durationMs": 31250,
  "totalKeystrokes": 121,
  "errorKeystrokes": 8,
  "wpmSamples": [{ "t": 1, "wpm": 36 }, { "t": 2, "wpm": 42 }, { "t": 31.25, "wpm": 43.4 }]
}
```

```json
201 Created
{ "raceId": "9a7c1e2b-4d5f-4a8b-8c3e-1f2d3b4a5c6d" }
```

Errors: `400 VALIDATION_ERROR` (schema, too few keystrokes, or WPM above the 250 plausibility
cap), `401`, `404` (passage not found).

### `GET /races/:id`

A saved race (duel or practice), for the shareable `/races/:id` page. Public: anyone with the
link can view it. Participants come in the order they were saved; use `place` to rank them.

```json
200 OK
{
  "id": "1c9e4f2a-6b3d-4e8a-9f1c-7d2b5a8e3c40",
  "mode": "DUEL",
  "startedAt": "2026-12-12T19:04:03.120Z",
  "endedAt": "2026-12-12T19:04:38.420Z",
  "passage": { "id": "3d2e…", "text": "The quick brown fox…", "source": "Team-written", "difficulty": "EASY" },
  "participants": [
    { "displayName": "speedy_kim", "isGuest": false, "place": 1, "result": "WIN", "status": "FINISHED",
      "wpm": 61.2, "accuracy": 0.972, "durationMs": 22150, "wpmSamples": [{ "t": 1, "wpm": 48 }, { "t": 22.15, "wpm": 61.2 }] },
    { "displayName": "guest_ray", "isGuest": true, "place": 2, "result": "LOSS", "status": "FINISHED",
      "wpm": 38.4, "accuracy": 0.91, "durationMs": 35300, "wpmSamples": [{ "t": 1, "wpm": 30 }, { "t": 35.3, "wpm": 38.4 }] }
  ]
}
```

For `SOLO` races `place` and `result` are `null`. Errors: `400` (not a UUID), `404`.

### `GET /me/races`

The logged-in user's race history, newest first.

| Query      | Default | Rules                   |
| ---------- | ------- | ----------------------- |
| `page`     | `1`     | Integer ≥ 1             |
| `pageSize` | `20`    | 1–100                   |
| `mode`     | `all`   | `all`, `solo` or `duel` |

```json
200 OK
{
  "items": [
    { "raceId": "1c9e4f2a-6b3d-4e8a-9f1c-7d2b5a8e3c40", "mode": "DUEL", "startedAt": "2026-12-12T19:04:03.120Z",
      "opponentName": "guest_ray", "wpm": 61.2, "accuracy": 0.972, "result": "WIN", "status": "FINISHED" },
    { "raceId": "9a7c1e2b-4d5f-4a8b-8c3e-1f2d3b4a5c6d", "mode": "SOLO", "startedAt": "2026-12-12T18:51:40.000Z",
      "opponentName": null, "wpm": 43.4, "accuracy": 0.934, "result": null, "status": "FINISHED" }
  ],
  "page": 1, "pageSize": 20, "totalItems": 2, "totalPages": 1
}
```

### `GET /me/stats`

Summary and WPM trend for the stats dashboard.

| Query   | Default | Rules                   |
| ------- | ------- | ----------------------- |
| `range` | `30d`   | `7d`, `30d` or `all`    |
| `mode`  | `all`   | `all`, `solo` or `duel` |

```json
200 OK
{
  "range": "30d",
  "mode": "all",
  "summary": {
    "totalRaces": 2, "wins": 1, "losses": 0, "draws": 0,
    "bestWpm": 61.2, "avgWpmLast10": 52.3, "avgAccuracy": 0.953
  },
  "trend": [
    { "raceId": "9a7c…", "startedAt": "2026-12-12T18:51:40.000Z", "wpm": 43.4, "accuracy": 0.934, "mode": "SOLO", "rollingAvgWpm": 43.4 },
    { "raceId": "1c9e…", "startedAt": "2026-12-12T19:04:03.120Z", "wpm": 61.2, "accuracy": 0.972, "mode": "DUEL", "rollingAvgWpm": 52.3 }
  ]
}
```

- Every saved race counts, including DNF and forfeits. `wins`/`losses`/`draws` count duels only.
- `bestWpm`, `avgWpmLast10` and `avgAccuracy` are `null` when there are no races in the range.
- `trend` is oldest → newest, at most 200 points; `rollingAvgWpm` averages the last 5 races.

## Socket.IO events

Connect with the Socket.IO 4 client to the site's own origin (path `/socket.io`). The session
cookie goes along with the handshake, so a logged-in user is recognised automatically; anyone else
is a guest. Each socket can be in one room at a time.

```ts
import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@keyclashr/shared';

const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(); // same origin: the cookie is sent automatically
```

Limits: 20 inbound events per second per socket (extra events are dropped) and 10 room creations
per minute per IP. Browser handshakes must come from the same origin.

### Client → server

| Event           | Payload                                          | Ack                  | Allowed in                                               |
| --------------- | ------------------------------------------------ | -------------------- | -------------------------------------------------------- |
| `room:create`   | `{ nickname? }`                                  | `Result<JoinedRoom>` | not already in a room                                    |
| `room:join`     | `{ code, nickname?, seatToken? }`                | `Result<JoinedRoom>` | `waiting` (new seat); any phase with a valid `seatToken` |
| `room:leave`    | —                                                | —                    | any                                                      |
| `player:ready`  | `{ ready: boolean }`                             | —                    | `lobby`, or un-ready during `countdown`                  |
| `race:progress` | `{ position, totalKeystrokes, errorKeystrokes }` | —                    | `racing`                                                 |
| `race:rematch`  | —                                                | —                    | `results`, both seats filled                             |

- **Nicknames:** guests must send a `nickname` (3–20 letters, digits or `_`). For logged-in
  users it's ignored and their username is used.
- **Room codes** are 6 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0/O/1/I/L). The
  server trims and uppercases them, so `" abc23k "` works.
- **Seat tokens:** the `room:create`/`room:join` ack carries a `seatToken`. The client keeps it in
  `sessionStorage` under `kc_seat_<CODE>` and sends it back on `room:join` to reclaim the same
  seat after a reload or a dropped connection (within the 15 s grace period).
- **Progress** is sent at most every 150 ms while typing. `position` is the number of correct
  characters typed so far (it can go down after a backspace); the keystroke counters may never go
  down. The server checks each update for plausibility and computes WPM itself
  ([ADR 0006](adrs/0006-server-authoritative-scoring.md)).

**Example: create a room as a guest**

```ts
socket.emit('room:create', { nickname: 'guest_ray' }, (res) => {
  if (!res.ok) return showError(res.error.code); // e.g. 'SERVER_BUSY'
  const { seatId, seatToken, room } = res.data; // 'A', 'q3V…', { phase: 'waiting', code: 'K7PX2M', … }
  sessionStorage.setItem(`kc_seat_${room.code}`, seatToken);
});
```

```json
{
  "ok": true,
  "data": {
    "seatId": "A",
    "seatToken": "q3VhN0b5yH8cZ1tW4kR7mJ2xP6sD9fGe",
    "room": {
      "phase": "waiting",
      "code": "K7PX2M",
      "serverNow": 1765566243120,
      "seats": [
        {
          "seatId": "A",
          "displayName": "guest_ray",
          "isGuest": true,
          "ready": false,
          "connection": "connected",
          "graceEndsAt": null
        }
      ]
    }
  }
}
```

When reclaiming a seat **during a race**, `JoinedRoom` also has `resumeProgress` (that seat's last
accepted position and keystroke counts), sent only to that socket, so the typing box can pick up
where it left off.

### Server → client

| Event           | Payload                               | When                                                                                                       |
| --------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `room:state`    | `RoomSnapshot`                        | Every phase, seat, ready, connection or rematch change. The client's single source of truth for the phase. |
| `race:progress` | `{ seatId, position, wpm, finished }` | After each accepted progress update, to everyone in the room (the client ignores its own echo).            |
| `server:error`  | `{ code, message }`                   | A rejected event that has no ack (e.g. `player:ready` in the wrong phase, invalid progress, room expired). |

`RoomSnapshot` is a discriminated union on `phase`. Every phase has `code`, `seats` and
`serverNow` (server clock, epoch ms; the client uses it to correct its own clock for the
countdown and timer). The other fields depend on the phase:

| `phase`     | Extra fields                                                                                                                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `waiting`   | — (0–1 seats filled)                                                                                                                                                                           |
| `lobby`     | — (2 seats; see each seat's `ready`)                                                                                                                                                           |
| `countdown` | `passage`, `startsAt`                                                                                                                                                                          |
| `racing`    | `passage`, `startedAt`, `endsAt` (time cap), `progress: { A?, B? }` (each `{ position, wpm, finished, finishStats? }`; `finishStats` = `{ accuracy, durationMs }` once that seat has finished) |
| `results`   | `passage`, `results: { raceId, participants }`, `rematchRequestedBy: SeatId[]`                                                                                                                 |

`results.raceId` is the saved race's ID (link to `/races/:id`), or `null` if the race wasn't saved
(guests only, or a database error). It may arrive in a second `room:state` a moment after the
first `results` snapshot, once the save finishes.

**Example: a `racing` snapshot**

```json
{
  "phase": "racing",
  "code": "K7PX2M",
  "serverNow": 1765566258100,
  "seats": [
    {
      "seatId": "A",
      "displayName": "guest_ray",
      "isGuest": true,
      "ready": true,
      "connection": "connected",
      "graceEndsAt": null
    },
    {
      "seatId": "B",
      "displayName": "speedy_kim",
      "isGuest": false,
      "ready": true,
      "connection": "disconnected",
      "graceEndsAt": 1765566265000
    }
  ],
  "passage": {
    "id": "3d2e…",
    "text": "The quick brown fox…",
    "source": "Team-written",
    "difficulty": "EASY",
    "charCount": 113
  },
  "startedAt": 1765566246500,
  "endsAt": 1765566426500,
  "progress": {
    "A": { "position": 41, "wpm": 42.4, "finished": false },
    "B": { "position": 37, "wpm": 38.3, "finished": false }
  }
}
```

### Disconnects

If a socket drops, its seat shows `connection: "disconnected"` with a `graceEndsAt` 15 s ahead,
and everyone gets a new `room:state`. Rejoining with the seat token in time restores the seat.
Otherwise the seat is freed; during a race that player forfeits (and always loses). If both
players forfeit, the race is abandoned and nothing is saved. Full rules:
[`realtime.md`](realtime.md#disconnects-and-rematches-t-a-6) and the
[room state machine](system.md#room-state-machine).

## Error codes

One string union, `ErrorCode` in `shared/src/types/errors.ts`, used by REST and sockets.

| Code                     | Where                | Meaning                                                                                 |
| ------------------------ | -------------------- | --------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`       | REST 400             | Body, query or path failed its schema (or a business rule such as the plausibility cap) |
| `UNAUTHORIZED`           | REST 401             | No valid session, or wrong login details                                                |
| `FORBIDDEN`              | REST 403             | Reserved; no current endpoint returns it                                                |
| `NOT_FOUND`              | REST 404             | Unknown race, passage or `/api` route                                                   |
| `CONFLICT`               | REST 409             | Username or email already taken                                                         |
| `UNSUPPORTED_MEDIA_TYPE` | REST 415             | Body sent without `Content-Type: application/json`                                      |
| `RATE_LIMITED`           | REST 429, socket     | Too many requests, or too many rooms created                                            |
| `INTERNAL`               | REST 500/503, socket | Unexpected server error (generic message only)                                          |
| `ROOM_NOT_FOUND`         | socket               | No room with that code (or it expired)                                                  |
| `ROOM_FULL`              | socket               | Both seats taken, in the lobby                                                          |
| `RACE_IN_PROGRESS`       | socket               | Countdown or race running; only seat-token reclaim is allowed                           |
| `ALREADY_IN_ROOM`        | socket               | This socket or account is already seated (e.g. same user in another tab)                |
| `INVALID_SEAT_TOKEN`     | socket               | The seat token doesn't match a seat in that room                                        |
| `NOT_IN_ROOM`            | socket               | `player:ready`/`race:progress`/`race:rematch` sent before joining                       |
| `INVALID_PAYLOAD`        | socket               | A payload failed its schema, or a guest sent no nickname                                |
| `SERVER_BUSY`            | socket               | 500 rooms already open                                                                  |
