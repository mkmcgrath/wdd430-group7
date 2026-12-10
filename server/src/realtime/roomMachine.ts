import {
  accuracy,
  DEFAULT_RACE_TIMINGS,
  EMPTY_ROOM_TTL_MS,
  SAMPLE_INTERVAL_MS,
  MAX_WPM_SAMPLES,
  wpm,
  type ParticipantResult,
  type ParticipantStatus,
  type PassageDTO,
  type ProgressPayload,
  type RaceResults,
  type RaceTimings,
  type SeatId,
  type SeatView,
  type WpmSample,
} from '@keyclashr/shared';

// Internal, trusted inputs: RoomManager owns authentication, tokens, validation,
// passage selection, progress plausibility/sampling and execution of effects.
export type Seat = Readonly<SeatView & { userId: string | null }>;
export type Participant = Readonly<{
  seat: Seat;
  progress: Readonly<ProgressPayload>;
  status: ParticipantStatus | null;
  endedAt: number | null;
  wpmSamples: readonly WpmSample[];
  graceExpired?: true;
}>;
type Pair = readonly [Participant, Participant];
type Base = Readonly<{
  code: string;
  seats: readonly Seat[];
  timings: RaceTimings;
  lastActivityAt: number;
  emptySince: number | null;
  round: number;
}>;
type Race = Readonly<{
  passage: PassageDTO;
  startedAt: number;
  endsAt: number;
  participants: Pair;
}>;
export type Room = Base &
  (
    | { readonly phase: 'waiting' | 'lobby' | 'closed' }
    | { readonly phase: 'countdown'; readonly passage: PassageDTO; readonly startsAt: number }
    | ({ readonly phase: 'racing' } & Race)
    | ({
        readonly phase: 'results';
        readonly results: RaceResults;
        readonly rematchRequestedBy: readonly SeatId[];
      } & Race)
  );
export type RoomTimer = Readonly<{
  kind: 'countdown' | 'timeCap' | 'sample' | 'idle' | 'empty' | 'grace';
  at: number;
  round: number;
  seatId?: SeatId;
}>;
export type RoomEvent =
  | { type: 'join'; seat: Seat }
  | { type: 'leave' | 'disconnect' | 'reconnect'; seatId: SeatId }
  // Supply a preselected passage; only the toggle completing readiness uses it.
  | { type: 'ready'; seatId: SeatId; ready: true; passage: PassageDTO }
  | { type: 'ready'; seatId: SeatId; ready: false; passage?: PassageDTO }
  | { type: 'rematch'; seatId: SeatId; passage?: PassageDTO }
  | { type: 'timer'; timer: RoomTimer }
  // Accepted progress and samples only; raw socket payloads never enter here.
  | {
      type: 'progress';
      seatId: SeatId;
      progress: Readonly<ProgressPayload>;
      wpmSamples: readonly WpmSample[];
    };
export type RoomEffect =
  | { type: 'broadcast' }
  | { type: 'schedule'; timer: RoomTimer }
  | { type: 'cancel'; timer: RoomTimer }
  | { type: 'persist'; room: Extract<Room, { phase: 'results' }> }
  | { type: 'close'; reason: 'abandoned' | 'idle' | 'empty' };
export type Transition = { room: Room; effects: readonly RoomEffect[] };

export function canJoinOpenSeat(room: Room): boolean {
  return (room.phase === 'waiting' || room.phase === 'results') && room.seats.length < 2;
}

export function createRoom(
  code: string,
  now: number,
  timings: RaceTimings = DEFAULT_RACE_TIMINGS,
): Room {
  return {
    code,
    phase: 'waiting',
    seats: [],
    timings: { ...timings },
    lastActivityAt: now,
    emptySince: now,
    round: 0,
  };
}

/** Also used by RoomManager to arm the initial empty/idle timers on creation. */
export function roomTimers(room: Room): readonly RoomTimer[] {
  if (room.phase === 'closed') return [];
  const timers: RoomTimer[] = [];
  const add = (kind: RoomTimer['kind'], at: number, seatId?: SeatId) => {
    timers.push({ kind, at, round: room.round, ...(seatId ? { seatId } : {}) });
  };
  if (room.phase === 'countdown') add('countdown', room.startsAt);
  else if (room.phase === 'racing') {
    add('timeCap', room.endsAt);
    const active = room.participants.filter(
      (p) => p.status === null && p.wpmSamples.length < MAX_WPM_SAMPLES - 1,
    );
    if (active.length > 0) {
      const latest = Math.max(...active.map((p) => p.wpmSamples.at(-1)?.t ?? 0));
      const at =
        room.startedAt +
        (Math.floor((latest * 1000) / SAMPLE_INTERVAL_MS) + 1) * SAMPLE_INTERVAL_MS;
      if (at < room.endsAt) add('sample', at);
    }
  } else {
    add('idle', room.lastActivityAt + room.timings.roomIdleTimeoutMs);
    if (room.emptySince !== null) add('empty', room.emptySince + EMPTY_ROOM_TTL_MS);
  }
  for (const seat of room.seats) {
    if (seat.graceEndsAt !== null) add('grace', seat.graceEndsAt, seat.seatId);
  }
  return timers;
}

function sameTimer(a: RoomTimer, b: RoomTimer): boolean {
  return a.kind === b.kind && a.at === b.at && a.round === b.round && a.seatId === b.seatId;
}

function base(room: Room): Base {
  return {
    code: room.code,
    seats: room.seats,
    timings: room.timings,
    lastActivityAt: room.lastActivityAt,
    emptySince: room.emptySince,
    round: room.round,
  };
}

function reset(room: Room, seats: readonly Seat[], now: number): Room {
  return {
    ...base(room),
    phase: seats.length === 2 ? 'lobby' : 'waiting',
    seats: seats.map((seat) => ({ ...seat, ready: false })),
    lastActivityAt: now,
    emptySince: seats.length === 0 ? now : null,
  };
}

function countdown(room: Room, passage: PassageDTO, now: number): Room {
  return {
    ...base(room),
    phase: 'countdown',
    passage,
    startsAt: now + room.timings.countdownMs,
    round: room.round + 1,
    lastActivityAt: now,
  };
}

function endParticipant(
  participant: Participant,
  status: ParticipantStatus,
  at: number,
  startedAt: number,
): Participant {
  if (participant.status !== null) return participant;
  const elapsed = at - startedAt;
  return {
    ...participant,
    status,
    endedAt: at,
    wpmSamples: [
      ...participant.wpmSamples.filter((sample) => sample.t !== elapsed / 1000),
      { t: elapsed / 1000, wpm: wpm(participant.progress.position, elapsed) },
    ],
  };
}

function rank(a: Participant, b: Participant): number {
  const priority = { FINISHED: 0, DNF: 1, FORFEIT: 2 };
  if (a.status === null || b.status === null) throw new Error('Cannot rank an active participant');
  if (a.status !== b.status) return priority[a.status] - priority[b.status];
  if (a.status === 'FINISHED') return (a.endedAt ?? 0) - (b.endedAt ?? 0);
  return b.progress.position - a.progress.position;
}

function settle(room: Extract<Room, { phase: 'racing' }>): Room {
  const [a, b] = room.participants;
  if ((a.status === 'FORFEIT' && b.status === 'FORFEIT') || (a.graceExpired && b.graceExpired))
    return { ...base(room), phase: 'closed' };
  if (a.status === null || b.status === null) return room;
  const order = rank(a, b);
  const results: RaceResults = {
    raceId: null,
    participants: room.participants.map((p, index): ParticipantResult => {
      if (p.status === null || p.endedAt === null)
        throw new Error('Cannot score an active participant');
      const won = index === 0 ? order < 0 : order > 0;
      const durationMs = p.endedAt - room.startedAt;
      return {
        seatId: p.seat.seatId,
        displayName: p.seat.displayName,
        isGuest: p.seat.isGuest,
        status: p.status,
        place: order === 0 || won ? 1 : 2,
        result: order === 0 ? 'DRAW' : won ? 'WIN' : 'LOSS',
        durationMs,
        wpm: wpm(p.progress.position, durationMs),
        accuracy: accuracy(p.progress.totalKeystrokes, p.progress.errorKeystrokes),
        wpmSamples: [...p.wpmSamples],
      };
    }),
  };
  return { ...room, phase: 'results', results, rematchRequestedBy: [] };
}

function depart(room: Room, seatId: SeatId, at: number, graceExpired = false): Room {
  const seats = room.seats.filter((seat) => seat.seatId !== seatId);
  if (room.phase !== 'racing') return reset(room, seats, at);
  const end = (p: Participant): Participant => {
    if (p.seat.seatId !== seatId) return p;
    const ended = endParticipant(p, 'FORFEIT', at, room.startedAt);
    return graceExpired ? { ...ended, graceExpired: true } : ended;
  };
  const next: Extract<Room, { phase: 'racing' }> = {
    ...room,
    seats,
    lastActivityAt: at,
    emptySince: seats.length === 0 ? at : null,
    participants: [end(room.participants[0]), end(room.participants[1])],
  };
  // A finished but disconnected opponent can still reclaim their seat. Wait
  // for their reconnect, grace deadline, or the race cap before settling.
  return graceExpired && seats.some((seat) => seat.connection === 'disconnected')
    ? next
    : settle(next);
}

function reduce(room: Room, event: RoomEvent, now: number): Room {
  if (room.phase === 'closed') return room;
  if (event.type === 'timer') {
    if (now < event.timer.at || !roomTimers(room).some((timer) => sameTimer(timer, event.timer)))
      return room;
    switch (event.timer.kind) {
      case 'idle':
      case 'empty':
        return { ...base(room), phase: 'closed' };
      case 'grace':
        return event.timer.seatId ? depart(room, event.timer.seatId, event.timer.at, true) : room;
      case 'countdown': {
        if (room.phase !== 'countdown') return room;
        const [a, b] = room.seats;
        if (!a || !b) return room;
        const participant = (seat: Seat): Participant => ({
          seat,
          progress: { position: 0, totalKeystrokes: 0, errorKeystrokes: 0 },
          status: null,
          endedAt: null,
          wpmSamples: [],
        });
        return {
          ...base(room),
          phase: 'racing',
          passage: room.passage,
          startedAt: room.startsAt,
          endsAt: room.startsAt + room.timings.raceTimeCapMs,
          participants: [participant(a), participant(b)],
        };
      }
      case 'sample': {
        if (room.phase !== 'racing') return room;
        const elapsed = event.timer.at - room.startedAt;
        const sample = (p: Participant): Participant =>
          p.status !== null || p.wpmSamples.length >= MAX_WPM_SAMPLES - 1
            ? p
            : {
                ...p,
                wpmSamples: [
                  ...p.wpmSamples,
                  { t: elapsed / 1000, wpm: wpm(p.progress.position, elapsed) },
                ],
              };
        return {
          ...room,
          participants: [sample(room.participants[0]), sample(room.participants[1])],
        };
      }
      case 'timeCap': {
        if (room.phase !== 'racing') return room;
        const end = (p: Participant) => endParticipant(p, 'DNF', room.endsAt, room.startedAt);
        return settle({
          ...room,
          lastActivityAt: room.endsAt,
          participants: [end(room.participants[0]), end(room.participants[1])],
        });
      }
    }
  }
  if (event.type === 'join') {
    if (
      !canJoinOpenSeat(room) ||
      room.seats.some(
        (seat) =>
          seat.seatId === event.seat.seatId ||
          (event.seat.userId !== null && seat.userId === event.seat.userId),
      )
    )
      return room;
    return reset(
      room,
      [...room.seats, { ...event.seat, ready: false, connection: 'connected', graceEndsAt: null }],
      now,
    );
  }
  const seat = room.seats.find((candidate) => candidate.seatId === event.seatId);
  if (!seat) return room;
  if (event.type === 'disconnect') {
    if (seat.connection === 'disconnected') return room;
    return {
      ...room,
      lastActivityAt: now,
      seats: room.seats.map((s) =>
        s === seat
          ? { ...s, connection: 'disconnected', graceEndsAt: now + room.timings.disconnectGraceMs }
          : s,
      ),
    };
  }
  if (event.type === 'reconnect') {
    if (seat.connection === 'connected') return room;
    const next: Room = {
      ...room,
      lastActivityAt: now,
      seats: room.seats.map((s) =>
        s === seat ? { ...s, connection: 'connected', graceEndsAt: null } : s,
      ),
    };
    return next.phase === 'racing' ? settle(next) : next;
  }
  if (event.type === 'leave') return depart(room, seat.seatId, now);
  if (seat.connection !== 'connected') return room;
  switch (event.type) {
    case 'ready': {
      if (room.phase === 'countdown' && !event.ready) return reset(room, room.seats, now);
      if (room.phase !== 'lobby' || seat.ready === event.ready) return room;
      const next = {
        ...room,
        lastActivityAt: now,
        seats: room.seats.map((s) => (s === seat ? { ...s, ready: event.ready } : s)),
      };
      return event.ready && next.seats.every((s) => s.ready)
        ? countdown(next, event.passage, now)
        : next;
    }
    case 'rematch': {
      if (
        room.phase !== 'results' ||
        room.seats.length !== 2 ||
        room.rematchRequestedBy.includes(seat.seatId)
      )
        return room;
      const requests = [...room.rematchRequestedBy, seat.seatId];
      if (requests.length === 2) {
        if (!event.passage || event.passage.id === room.passage.id) return room;
        return countdown(
          { ...room, seats: room.seats.map((s) => ({ ...s, ready: true })) },
          event.passage,
          now,
        );
      }
      return { ...room, rematchRequestedBy: requests, lastActivityAt: now };
    }
    case 'progress': {
      if (room.phase !== 'racing' || now < room.startedAt) return room;
      const current = room.participants.find((p) => p.seat.seatId === seat.seatId);
      if (!current || current.status !== null) return room;
      const update = (p: Participant): Participant => {
        if (p !== current) return p;
        const next = { ...p, progress: { ...event.progress }, wpmSamples: [...event.wpmSamples] };
        return event.progress.position === room.passage.charCount
          ? endParticipant(next, 'FINISHED', now, room.startedAt)
          : next;
      };
      return settle({
        ...room,
        lastActivityAt: now,
        participants: [update(room.participants[0]), update(room.participants[1])],
      });
    }
  }
}

/** Pure: no clocks, I/O, random values or input mutation. Invalid/stale events are no-ops.
 * Deadlines are applied chronologically before the event, even if callbacks arrive late.
 */
export function transition(room: Room, event: RoomEvent, now: number): Transition {
  let current = room;
  const effects: RoomEffect[] = [];
  for (;;) {
    const due = roomTimers(current)
      .filter((timer) => timer.at <= now)
      .sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    const next = applyTransition(current, { type: 'timer', timer: due }, due.at);
    if (next.room === current) break;
    current = next.room;
    effects.push(...next.effects);
  }
  const next = applyTransition(current, event, now);
  return { room: next.room, effects: [...effects, ...next.effects] };
}

function applyTransition(room: Room, event: RoomEvent, now: number): Transition {
  const next = reduce(room, event, now);
  if (next === room) return { room, effects: [] };
  const before = roomTimers(room);
  const after = roomTimers(next);
  const effects: RoomEffect[] = [];
  for (const timer of before)
    if (!after.some((t) => sameTimer(t, timer))) effects.push({ type: 'cancel', timer });
  for (const timer of after)
    if (!before.some((t) => sameTimer(t, timer))) effects.push({ type: 'schedule', timer });
  if (next.phase === 'closed') {
    effects.push({
      type: 'close',
      reason:
        event.type === 'timer' && (event.timer.kind === 'idle' || event.timer.kind === 'empty')
          ? event.timer.kind
          : 'abandoned',
    });
  } else {
    if (
      next.phase === 'results' &&
      room.phase === 'racing' &&
      next.participants.some((p) => p.seat.userId !== null)
    )
      effects.push({ type: 'persist', room: next });
    if (
      (event.type !== 'progress' && !(event.type === 'timer' && event.timer.kind === 'sample')) ||
      next.phase !== room.phase ||
      (next.phase === 'racing' &&
        next.participants.some(
          (p, i) => room.phase === 'racing' && p.status !== room.participants[i]?.status,
        ))
    )
      effects.push({ type: 'broadcast' });
  }
  return { room: next, effects };
}
