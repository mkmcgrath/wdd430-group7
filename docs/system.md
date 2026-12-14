# System design

How KeyClashr fits together: the parts, how a request and a live race move through them, the
room state machine, and where it all runs. For exact payloads see [`api.md`](api.md); for the
tables see [`data-model.md`](data-model.md); for why each choice was made see the
[ADRs](adrs/).

- [Architecture](#architecture)
- [Code layout](#code-layout)
- [REST request flow](#rest-request-flow)
- [Realtime flows](#realtime-flows): [joining a room](#joining-a-room), [race progress](#race-progress), [finishing and saving](#finishing-and-saving-a-duel)
- [Room state machine](#room-state-machine)
- [Client state](#client-state)
- [Infrastructure](#infrastructure)
- [Security in brief](#security-in-brief)

## Architecture

KeyClashr is **one Node process** that serves the React app, the REST API and the Socket.IO
server from the same origin ([ADR 0002](adrs/0002-spa-and-express-on-one-service.md)), backed by
one Postgres database.

```mermaid
flowchart LR
  subgraph Browser
    UI[React 19 SPA<br/>Vite build, Tailwind]
    ZS[Zustand race store]
    TQ[TanStack Query cache]
    UI --- ZS
    UI --- TQ
  end

  subgraph Render["Render web service (single Node 22 process)"]
    EX[Express 5<br/>REST /api/v1/*<br/>+ static client files]
    IO[Socket.IO 4<br/>RoomManager in memory]
    SV[Services<br/>auth / passages / races / stats]
    EX --> SV
    IO --> SV
  end

  DB[(Neon Postgres 16<br/>via Prisma 7)]

  TQ -- "HTTPS JSON + session cookie" --> EX
  ZS -- "WebSocket (Socket.IO) + session cookie" --> IO
  SV --> DB
```

- **One deployable.** Express serves the built client (`client/dist`), the API under `/api/v1`
  and Socket.IO at `/socket.io`. Same origin, so there's no CORS in production and the session
  cookie reaches both the API and the socket handshake.
- **Development** runs Vite on :5173 (hot reload) and the server on :3000. Vite proxies `/api` and
  `/socket.io` (with `ws: true`) to Express, so the browser still sees one origin.
- **SPA fallback.** Any `GET` that isn't `/api/*` or a built asset returns `index.html`, so deep
  links like `/r/K7PX2M` and `/races/<id>` work on reload. Unknown `/api/*` paths return a JSON 404.
- **Shared contracts.** `shared/` holds the constants, scoring formulas, Zod schemas and socket
  event types that both client and server import
  ([ADR 0001](adrs/0001-monorepo-with-shared-package.md)). A contract change breaks the build on
  both sides at once.
- **What's persisted.** Only finished things: accounts, sessions, completed duels and saved
  practice runs. Rooms and races in progress live in the server's memory
  ([ADR 0007](adrs/0007-in-memory-room-state.md)).

## Code layout

npm workspaces: `shared`, `server`, `client`, `e2e`.

| Path                                       | What's there                                                                                                                                                                                                |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/src/`                              | `constants.ts` (every gameplay number), `scoring.ts` (`wpm()`, `accuracy()`), `schemas/` (Zod: auth, passage, race, stats, socket), `types/` (`ErrorCode`, `Result<T>`, `Paginated<T>`), `socket-events.ts` |
| `server/src/index.ts`                      | Bootstrap: validated env, Prisma, HTTP server, Socket.IO, graceful shutdown                                                                                                                                 |
| `server/src/app.ts`                        | `createApp()`: helmet + CSP, pino logging, rate limits, JSON-only bodies, routers, error handler. No `listen()`, so tests use supertest.                                                                    |
| `server/src/http/`                         | Thin routers (parse → service → respond) and middleware: `validate`, `requireAuth`, `requireJson`, `rateLimit`, `errorHandler`                                                                              |
| `server/src/auth/`                         | Passwords (bcrypt), sessions, cookie, and the session resolver shared by REST and sockets                                                                                                                   |
| `server/src/passages/`, `races/`, `stats/` | Services: random passage, duel and practice persistence, saved race detail, history and stats aggregation                                                                                                   |
| `server/src/realtime/`                     | `server.ts` (typed Socket.IO, handshake auth, rate limits), `RoomManager.ts` (rooms, sockets, timers, effects), `roomMachine.ts` (**pure** phase transitions), `progress.ts` (progress validation)          |
| `server/prisma/`                           | Schema, migrations, seed script and `seed-data/passages.json`                                                                                                                                               |
| `client/src/app/`                          | Router (lazy routes), providers, layout, header, error boundary                                                                                                                                             |
| `client/src/pages/`                        | One component per route: Home, Practice, Room, SavedRace, Stats, Login, Register, NotFound                                                                                                                  |
| `client/src/features/`                     | `typing/` (pure typing reducer + input), `race/` (socket transport, race store, lobby → results views), `practice/`, `stats/`, `auth/`                                                                      |
| `client/src/components/ui/`                | Presentational building blocks (Button, Card, ProgressTrack, ChartWithTable, …), no data fetching                                                                                                           |
| `client/src/lib/`                          | `apiClient()`, query keys, socket factory, storage keys, formatters                                                                                                                                         |
| `e2e/`                                     | Playwright config, fixtures (`playerA`, `playerB`) and tests against the production build                                                                                                                   |

Unit tests sit next to the code as `*.test.ts(x)`; integration tests that need Postgres are
`*.integration.test.ts` ([ADR 0012](adrs/0012-testing-strategy.md)).

## REST request flow

Every REST call takes the same path. Example: the stats page loading for a logged-in user.

```mermaid
sequenceDiagram
    autonumber
    participant P as StatsPage (React)
    participant Q as TanStack Query
    participant A as apiClient()
    participant E as Express /api/v1
    participant S as statsService
    participant D as Postgres

    P->>Q: useQuery(['me','stats',{range,mode}])
    Q->>A: apiClient('/me/stats?range=30d&mode=all', statsDtoSchema)
    A->>E: GET /api/v1/me/stats (cookie kc_session)
    E->>E: rate limit → validate(query) → requireAuth
    E->>D: find Session by sha256(token), check expiry
    E->>S: stats(userId, {range, mode})
    S->>D: aggregate + groupBy + findMany (in parallel)
    S-->>E: StatsDTO (parsed with the shared schema)
    E-->>A: 200 JSON, Cache-Control: no-store
    A->>A: statsDtoSchema.parse(body)
    A-->>Q: typed StatsDTO
    Q-->>P: data → summary cards, charts, table
```

On failure, `errorHandler` turns any thrown `AppError` (or Zod error) into the standard
`{ error: { code, message, details? } }` body, and `apiClient` throws an `ApiClientError` with that
code, which the page shows as an error state with a retry button.

## Realtime flows

The server is the authority for everything that matters in a duel: the phase, positions, finish
times, WPM and placement ([ADR 0006](adrs/0006-server-authoritative-scoring.md)). The client
renders what the server says and keeps only the typing state of the current word locally.

### Joining a room

The creator gets a link like `https://keyclashr.onrender.com/r/K7PX2M` and sends it to a friend.

```mermaid
sequenceDiagram
    autonumber
    participant B as Player B browser
    participant ST as raceStore (Zustand)
    participant IO as Socket.IO server
    participant RM as RoomManager
    participant M as roomMachine.transition()
    participant A as Player A browser

    B->>ST: open /r/K7PX2M → join('K7PX2M', nickname)
    ST->>IO: connect (handshake carries kc_session cookie if logged in)
    IO->>IO: io.use(): resolve session → socket.data.userId / username (or guest)
    ST->>IO: room:join { code, nickname?, seatToken? (from sessionStorage) }
    IO->>IO: Zod-parse payload, rate limit
    IO->>RM: join(socket, code, …)
    RM->>RM: room exists? seat free (or seat token valid)? already seated?
    RM->>M: transition(room, { type: 'join', seat B }, now)
    M-->>RM: { room: phase lobby, effects: [broadcast, …] }
    RM->>IO: socket.join('room:K7PX2M')
    IO-->>ST: ack { ok: true, data: { seatId: 'B', seatToken, room } }
    ST->>ST: save seatToken → sessionStorage kc_seat_K7PX2M; status = inRoom
    RM-->>A: room:state (phase: lobby, 2 seats)
    RM-->>B: room:state (phase: lobby, 2 seats)
```

If anything fails (no such room, room full, race in progress, bad nickname) the ack is
`{ ok: false, error: { code } }` and the page shows a specific message with a way back home.
Reloading the page re-runs the same flow, and the stored seat token reclaims seat B instead of
taking a new one.

### Race progress

When both players are ready, the machine picks a passage, enters `countdown` with a server
`startsAt`, then `racing`. Each client corrects for clock skew with
`clockOffsetMs = snapshot.serverNow − Date.now()`, so both countdowns hit zero together.

```mermaid
sequenceDiagram
    autonumber
    participant K as Keyboard
    participant T as typingReducer (local)
    participant TH as progress throttle (150 ms)
    participant IO as Socket.IO server
    participant RM as RoomManager + progress.ts
    participant O as Opponent browser

    K->>T: keystroke
    T->>T: update current word, position, keystroke counts (pure, no network)
    T->>TH: { position, totalKeystrokes, errorKeystrokes }
    TH->>IO: race:progress (at most every 150 ms, latest value wins)
    IO->>RM: Zod-parse, ≤ 20 events/s per socket
    RM->>RM: phase racing? 0 ≤ position ≤ charCount? counters non-decreasing?
    RM->>RM: plausibility: wpm(position, now − startedAt + 1 s) ≤ 250
    alt accepted
        RM->>RM: store progress, compute live WPM (server clock)
        RM-->>O: race:progress { seatId, position, wpm, finished }
        opt position = charCount
            RM->>RM: mark FINISHED at server time → room:state to both
        end
    else rejected
        RM->>RM: ignore + log warning (5+ failures → flagged in logs)
    end
    Note over RM: every 1 s: record a { t, wpm } sample per player (for the chart)
```

Typing never waits for the network: the reducer updates the screen on the keystroke, and only
the throttled summary goes over the socket. The opponent's bar moves on each relayed
`race:progress`; full `room:state` snapshots are sent only for phase, seat and connection changes.

### Finishing and saving a duel

The race ends when both players are finished/DNF/forfeit or the 3-minute cap hits. The machine
ranks them (finished by time, then DNF by position, forfeit last; equal results draw) and enters
`results`.

```mermaid
sequenceDiagram
    autonumber
    participant M as roomMachine
    participant RM as RoomManager
    participant RS as raceService
    participant D as Postgres
    participant C as Both browsers

    M-->>RM: { phase: results, effects: [broadcast, persist?] }
    RM-->>C: room:state (results, raceId: null)
    opt at least one registered player, not abandoned
        RM->>RS: saveDuel(completed race)
        RS->>RS: Zod-check every value (§12.3)
        RS->>D: one transaction: Race + 2 RaceParticipant rows
        D-->>RS: raceId
        RS-->>RM: raceId
        RM-->>C: room:state (results, raceId) → "View saved result" link
    end
```

Players see their results immediately; saving happens after. If the save fails, it's logged and
the results stay on screen without the link. Guest-only duels are never saved.

## Room state machine

`server/src/realtime/roomMachine.ts` is a **pure function**,
`transition(room, event, now) → { room, effects }`, with no sockets, timers or database. It's
unit-tested on its own; `RoomManager` runs the effects it returns (broadcast, schedule/cancel a
timer, persist, close). Details: [`room-machine.md`](room-machine.md).

```mermaid
stateDiagram-v2
    [*] --> waiting: room:create
    waiting --> lobby: 2nd player joins
    lobby --> waiting: a seat is freed
    lobby --> countdown: both ready
    countdown --> lobby: un-ready / leave / grace expired
    countdown --> racing: startsAt reached
    racing --> results: all finished/DNF/forfeit, or time cap
    racing --> closed: both forfeit (abandoned)
    results --> countdown: both request rematch
    results --> waiting: a seat is freed
    waiting --> closed: empty 60s / idle 10min
    lobby --> closed: idle 10min
    results --> closed: empty 60s / idle 10min
    closed --> [*]
```

| Phase       | Meaning                                           | Can a new player join?                                 |
| ----------- | ------------------------------------------------- | ------------------------------------------------------ |
| `waiting`   | 0–1 seats filled                                  | Yes                                                    |
| `lobby`     | 2 seats filled, ready toggles shown               | No (`ROOM_FULL`)                                       |
| `countdown` | Passage chosen, `startsAt` set (3 s)              | No (`RACE_IN_PROGRESS`)                                |
| `racing`    | Race running until finish or `endsAt` (3 min cap) | No; a seat token can reclaim its own seat              |
| `results`   | Placement shown, rematch toggles                  | Only once a seat is free (room goes back to `waiting`) |
| `closed`    | Removed from memory                               | `ROOM_NOT_FOUND`                                       |

**Disconnects:** a dropped socket keeps its seat for 15 s (`graceEndsAt` in the snapshot). Coming
back with the seat token restores it, mid-race included (the join ack carries the last accepted
progress). When grace runs out the seat is freed; mid-race that player forfeits and the other can
keep going. If both forfeit, the race is abandoned and not saved.

**Timers** (countdown, time cap, grace, idle, empty-room) are all deadlines inside the room
state. Before handling any event, the machine first processes every deadline that has already
passed, in order, so a late timer callback can't let a late finish or reclaim slip through.

## Client state

| State                                               | Lives in                                                                                               | Why                                                                                    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Room phase, seats, opponent progress, results       | **Zustand** `raceStore` (discriminated union on `status`: `idle`, `connecting`, `joinError`, `inRoom`) | Pushed from the server; many components read slices via selectors                      |
| Current word, position, keystroke counts            | `useTypingEngine` (local `useReducer` in the race/practice view)                                       | Changes on every keystroke; keeping it out of global state avoids re-rendering the app |
| Current user, passages, saved races, history, stats | **TanStack Query**                                                                                     | Server data with caching, loading/error states and refetching                          |
| Stats filters (range, mode, page)                   | URL query string                                                                                       | Shareable and survives reload                                                          |
| Seat token, guest nickname                          | `sessionStorage` / `localStorage`                                                                      | Seat reclaim per tab; nickname remembered                                              |

[ADR 0008](adrs/0008-zustand-and-tanstack-query.md) explains the split.

## Infrastructure

```mermaid
flowchart LR
  Dev[Developer] -- "push branch / open PR" --> GH[GitHub<br/>mkmcgrath/wdd430-group7]
  GH --> CI[GitHub Actions<br/>lint-typecheck · test · build · e2e]
  CI -- "4 required checks" --> PR{PR mergeable?}
  PR -- "squash-merge to main" --> GH
  GH -- "main, after CI passes" --> R[Render web service<br/>free tier, Oregon]
  R -- "npm run start:prod:<br/>prisma migrate deploy, then node" --> R
  R -- "pooled DATABASE_URL" --> N[(Neon Postgres 16<br/>AWS us-west-2)]
  U[Players' browsers] -- "HTTPS + WSS" --> R
```

| Piece                    | Setup                                                                                                                                                                                                                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **GitHub**               | `main` is protected: PRs only, the 4 CI checks must pass, no force-push, rules apply to admins too.                                                                                                                                                                              |
| **GitHub Actions**       | `.github/workflows/ci.yml`: lint + typecheck, Vitest with coverage against a Postgres 16 service container, production build, then Playwright against that build.                                                                                                                |
| **Render**               | One free web service from `render.yaml` (Blueprint). Auto-deploys `main` **only after CI passes** on that commit. Build `npm ci --include=dev && npm run build`; start `npm run start:prod` (migrations, then the server). Health check `/api/v1/health`. Render terminates TLS. |
| **Neon**                 | Free Postgres 16. The app uses the pooled URL (`DATABASE_URL`); migrations use the direct one (`DIRECT_URL`).                                                                                                                                                                    |
| **Cold starts**          | The free tier sleeps after ~15 min idle; the first request then takes 30–60 s. When creating or joining a room is slow, Home and the room page say "The server may be waking up".                                                                                                |
| **Live rooms on deploy** | A deploy restarts the process, which drops rooms in progress. Saved races are unaffected.                                                                                                                                                                                        |

Setup from scratch, env vars, rollback and secret rotation: [`deployment.md`](deployment.md).
Why Render: [ADR 0011](adrs/0011-render-hosting-ci-gated-deploys.md). Why Neon:
[ADR 0004](adrs/0004-postgres-on-neon-with-prisma.md).

## Security in brief

- Passwords hashed with bcrypt (cost 12); sessions are random tokens stored only as SHA-256
  hashes; httpOnly `SameSite=Lax` cookie ([ADR 0005](adrs/0005-session-auth.md)).
- Every REST body/query/param and every socket payload is parsed with a shared Zod schema.
- Rate limits: 300 req/min/IP on the API, 10/min on register and login, 20 socket events/s,
  10 room creations/min/IP, 500 rooms max.
- helmet with a strict Content-Security-Policy (`default-src 'self'`; scripts and styles only
  from our own origin).
- Race scores are computed on the server and progress is plausibility-checked, so a modified
  client can't post an impossible result ([ADR 0006](adrs/0006-server-authoritative-scoring.md)).
- Logs (pino) redact cookies, `Set-Cookie`, authorization headers, passwords and seat tokens.
