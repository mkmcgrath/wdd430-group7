# Room transition function (T-A-3)

`server/src/realtime/roomMachine.ts` implements the lifecycle in requirements
§8.1 and placement in §7.4, independently of Socket.IO and the database.

`createRoom(code, now, timings?)` creates an empty waiting room. Join the creator
through a `join` event. `transition(room, event, now)` returns a new room and an
ordered list of effects without mutating its inputs. Time is injected as server
epoch milliseconds. Supply the configured `RaceTimings` at creation; defaults
come from `shared`.

## RoomManager integration

- Authenticate the caller, validate external payloads with the shared Zod
  schemas, check seat tokens and map rejected commands to socket error codes
  before dispatch. The machine accepts trusted internal events and treats
  inapplicable or duplicate commands as no-ops.
- Keep seat tokens and socket IDs outside this state. `reconnect` means the
  manager has already authenticated a seat reclaim. It must also prevent events
  from an old socket from affecting the replacement connection.
- Supply a preselected passage with `ready: true` and `rematch`.
  Un-ready events do not require a passage. The machine consumes
  it only when both players have opted in. The second rematch request must carry
  a different passage ID; otherwise it is ignored. Passage lookup and randomness
  belong to the manager.
- Validate progress bounds, monotonic keystroke counters and plausibility before
  dispatching `progress` (T-A-5). Supply accepted WPM samples with that event.
  The machine stores accepted progress, timestamps finishes, appends terminal
  samples and calculates final scores with the shared formulas. The manager
  handles periodic sampling and relays accepted progress through `race:progress`.
- Store the returned room, then execute the effects in order. `broadcast` means
  serialize the current state to the shared `RoomSnapshot` contract; internal
  state includes user IDs and must not be sent directly to clients. Normal
  per-keystroke updates do not request a full snapshot.
- Arm `roomTimers(room)` on initial creation. Subsequently execute `schedule`
  and `cancel` effects, retaining the complete timer descriptor in each callback.
  Dispatch callbacks as `{ type: 'timer', timer }` with the actual server time.
  Descriptors include kind, deadline, round and (for grace) seat ID, so cancelled
  and previous-round callbacks cannot advance the room.
- `persist` carries the completed race snapshot, including participant identities
  retained after seats are freed. It is emitted once when entering results if at
  least one participant is registered. Guest-only and abandoned races produce no
  persistence effect. Persistence and publishing a saved race ID are T-A-5 work;
  the machine initially returns `raceId: null`.
- `close` removes the room from the manager. Closed rooms accept no more events.

## Timing and lifecycle details

Before applying an event, the function processes all due deadlines in chronological
order. Delayed callbacks therefore cannot allow late finishes or seat reclaims,
and grace expiry before a time cap remains a forfeit. Countdown and terminal
timestamps use their scheduled deadlines, not the callback's arrival time.
At an equal grace/time-cap deadline, the time cap is processed first.

An un-ready command cancels the countdown and clears readiness. Freeing a seat
returns a non-racing room to `waiting`, consistent with the phase table's seat
counts and join rules (the diagram's countdown-to-lobby departure arrow is
interpreted as cancellation followed by freeing the seat).

During racing, seat removal forfeits an unfinished participant while preserving
their identity and accepted progress. A finished participant keeps their finish
if they later leave. One forfeit lets the opponent continue until finish or cap;
two forfeits close the room without saving. Both equal-time finishes and equal
DNF positions produce two first-place draws. Forfeits always lose.

Idle expiration runs only in waiting, lobby and results. Empty-room expiration
starts when the last seat is freed and is cancelled by a new join. Disconnects
retain the seat until grace expiry; reconnecting preserves phase and progress.

## Verification

Run `npx vitest run --project server server/src/realtime/roomMachine.test.ts` from
the repository root. Tests cover each phase/event combination, countdown and
timer boundaries, reconnect and grace expiry, all placement combinations,
rematches, expiration, effects, and determinism with deeply frozen inputs.

For focused coverage, run from `server/`:

```sh
npx vitest run src/realtime/roomMachine.test.ts --coverage --coverage.include='**/roomMachine.ts' --coverage.reporter=text
```
