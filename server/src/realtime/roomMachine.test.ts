import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RACE_TIMINGS,
  EMPTY_ROOM_TTL_MS,
  wpm,
  type PassageDTO,
  type SeatId,
} from '@keyclashr/shared';
import {
  createRoom,
  roomTimers,
  transition,
  type Participant,
  type Room,
  type RoomEvent,
  type RoomTimer,
  type Seat,
} from './roomMachine.js';

const passage: PassageDTO = {
  id: '00000000-0000-4000-8000-000000000001',
  text: 'a'.repeat(100),
  charCount: 100,
  difficulty: 'EASY',
  source: 'Test',
};
const otherPassage = { ...passage, id: '00000000-0000-4000-8000-000000000002' };
const seat = (seatId: SeatId, userId: string | null = null): Seat => ({
  seatId,
  userId,
  displayName: `Player${seatId}`,
  isGuest: userId === null,
  ready: false,
  connection: 'connected',
  graceEndsAt: null,
});
const participant = (seatId: SeatId): Participant => ({
  seat: seat(seatId),
  progress: { position: 0, totalKeystrokes: 0, errorKeystrokes: 0 },
  status: null,
  endedAt: null,
  wpmSamples: [],
});
function fixture(phase: Room['phase']): Room {
  const base = { ...createRoom('ABC234', 1000), seats: [seat('A'), seat('B')], emptySince: null };
  const race = {
    passage,
    startedAt: 1000,
    endsAt: 1000 + DEFAULT_RACE_TIMINGS.raceTimeCapMs,
    participants: [participant('A'), participant('B')] as const,
  };
  switch (phase) {
    case 'waiting':
      return { ...base, phase, seats: [seat('A')] };
    case 'lobby':
    case 'closed':
      return { ...base, phase };
    case 'countdown':
      return {
        ...base,
        phase,
        passage,
        startsAt: 2000,
        seats: base.seats.map((s) => ({ ...s, ready: true })),
      };
    case 'racing':
      return { ...base, phase, ...race };
    case 'results':
      return {
        ...base,
        phase,
        ...race,
        results: { raceId: null, participants: [] },
        rematchRequestedBy: [],
      };
  }
}
function timer(room: Room, kind: RoomTimer['kind'], seatId?: SeatId): RoomTimer {
  const found = roomTimers(room).find((t) => t.kind === kind && t.seatId === seatId);
  if (!found) throw new Error(`Missing ${kind} timer`);
  return found;
}
function fire(room: Room, kind: RoomTimer['kind'], seatId?: SeatId, now?: number) {
  const t = timer(room, kind, seatId);
  return transition(room, { type: 'timer', timer: t }, now ?? t.at);
}
function progress(room: Room, seatId: SeatId, position: number, now: number) {
  return transition(
    room,
    {
      type: 'progress',
      seatId,
      progress: { position, totalKeystrokes: position + 10, errorKeystrokes: 10 },
      wpmSamples: [{ t: 0, wpm: 0 }],
    },
    now,
  );
}
function freeze(value: unknown): void {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const child of Object.values(value)) freeze(child);
}

describe('room lifecycle (§8.1)', () => {
  it('creates an empty waiting room with configurable timers', () => {
    const room = createRoom('ABC234', 50, { ...DEFAULT_RACE_TIMINGS, roomIdleTimeoutMs: 123 });
    expect(room.phase).toBe('waiting');
    expect(roomTimers(room)).toEqual([
      { kind: 'idle', at: 173, round: 0 },
      { kind: 'empty', at: 50 + EMPTY_ROOM_TTL_MS, round: 0 },
    ]);
  });
  it('joins two seats, readies, counts down and starts at the scheduled timestamp', () => {
    let room = createRoom('ABC234', 0, {
      ...DEFAULT_RACE_TIMINGS,
      countdownMs: 100,
      raceTimeCapMs: 500,
    });
    room = transition(room, { type: 'join', seat: seat('A') }, 1).room;
    expect(room.phase).toBe('waiting');
    room = transition(room, { type: 'join', seat: seat('B') }, 2).room;
    expect(room.phase).toBe('lobby');
    room = transition(room, { type: 'ready', seatId: 'A', ready: true, passage }, 3).room;
    expect(room.phase).toBe('lobby');
    const ready = transition(room, { type: 'ready', seatId: 'B', ready: true, passage }, 4);
    expect(ready.room).toMatchObject({ phase: 'countdown', startsAt: 104, round: 1 });
    expect(ready.effects).toContainEqual({
      type: 'schedule',
      timer: { kind: 'countdown', at: 104, round: 1 },
    });
    room = fire(ready.room, 'countdown', undefined, 120).room;
    expect(room).toMatchObject({ phase: 'racing', startedAt: 104, endsAt: 604 });
    if (room.phase !== 'racing') throw new Error('Expected race');
    expect(room.participants.every((p) => p.status === null && p.progress.position === 0)).toBe(
      true,
    );
  });
  it('resets all readiness and cancels the timer on countdown un-ready', () => {
    const room = fixture('countdown');
    const result = transition(room, { type: 'ready', seatId: 'A', ready: false, passage }, 1500);
    expect(result.room.phase).toBe('lobby');
    expect(result.room.seats.map((s) => s.ready)).toEqual([false, false]);
    expect(result.effects).toContainEqual({ type: 'cancel', timer: timer(room, 'countdown') });
    expect(fire(room, 'countdown', undefined, 1999).room).toBe(room);
    expect(
      transition(result.room, { type: 'timer', timer: timer(room, 'countdown') }, 2000).room,
    ).toBe(result.room);
  });
  it.each(['waiting', 'lobby', 'countdown', 'results'] as const)(
    'frees a seat immediately in %s',
    (phase) => {
      const result = transition(fixture(phase), { type: 'leave', seatId: 'A' }, 1500);
      expect(result.room.phase).toBe('waiting');
      expect(result.room.seats.some((s) => s.seatId === 'A')).toBe(false);
      expect(result.room.seats.every((s) => !s.ready)).toBe(true);
      expect(result.effects).toContainEqual({ type: 'broadcast' });
    },
  );
  it('rejects occupied seats and a registered user taking both seats', () => {
    const room = { ...fixture('waiting'), seats: [seat('A', 'user')] };
    for (const incoming of [seat('A'), seat('B', 'user')])
      expect(transition(room, { type: 'join', seat: incoming }, 1500)).toEqual({
        room,
        effects: [],
      });
    expect(transition(room, { type: 'join', seat: seat('B', 'other') }, 1500).room.phase).toBe(
      'lobby',
    );
  });
});

describe('disconnect grace (§6.6)', () => {
  it.each(['waiting', 'lobby', 'countdown', 'racing', 'results'] as const)(
    'disconnects and reclaims in %s without changing the phase',
    (phase) => {
      const original = fixture(phase);
      const disconnected = transition(original, { type: 'disconnect', seatId: 'A' }, 1500);
      expect(disconnected.room.phase).toBe(phase);
      expect(disconnected.room.seats[0]).toMatchObject({
        connection: 'disconnected',
        graceEndsAt: 16500,
      });
      expect(disconnected.effects).toContainEqual({
        type: 'schedule',
        timer: { kind: 'grace', at: 16500, round: 0, seatId: 'A' },
      });
      expect(transition(disconnected.room, { type: 'disconnect', seatId: 'A' }, 1600).room).toBe(
        disconnected.room,
      );
      const reconnected = transition(disconnected.room, { type: 'reconnect', seatId: 'A' }, 1700);
      expect(reconnected.room.phase).toBe(phase);
      expect(reconnected.room.seats[0]).toMatchObject({
        connection: 'connected',
        graceEndsAt: null,
      });
      expect(reconnected.effects).toContainEqual({
        type: 'cancel',
        timer: timer(disconnected.room, 'grace', 'A'),
      });
    },
  );
  it.each(['waiting', 'lobby', 'countdown', 'results'] as const)(
    'frees the seat when grace expires in %s',
    (phase) => {
      // Short grace deliberately expires before the countdown.
      const original = {
        ...fixture(phase),
        timings: { ...DEFAULT_RACE_TIMINGS, disconnectGraceMs: 100 },
      };
      const room = transition(original, { type: 'disconnect', seatId: 'A' }, 1500).room;
      expect(fire(room, 'grace', 'A').room).toMatchObject({ phase: 'waiting' });
      expect(fire(room, 'grace', 'A').room.seats.some((s) => s.seatId === 'A')).toBe(false);
    },
  );
  it('keeps the last accepted progress on reconnect and ignores stale grace callbacks', () => {
    const advanced = progress(fixture('racing'), 'A', 20, 1500).room;
    const disconnected = transition(advanced, { type: 'disconnect', seatId: 'A' }, 1600).room;
    const reconnected = transition(disconnected, { type: 'reconnect', seatId: 'A' }, 1700).room;
    expect(reconnected).toMatchObject({ participants: [{ progress: { position: 20 } }, {}] });
    expect(
      transition(reconnected, { type: 'timer', timer: timer(disconnected, 'grace', 'A') }, 16600)
        .room,
    ).toMatchObject({
      phase: 'racing',
      seats: reconnected.seats,
      participants: [{ status: null, progress: { position: 20 } }, { status: null }],
    });
  });
  it('does not permit reclaim at the exact grace deadline', () => {
    const room = transition(fixture('racing'), { type: 'disconnect', seatId: 'A' }, 1500).room;
    const result = transition(room, { type: 'reconnect', seatId: 'A' }, 16500);
    expect(result.room.seats.map((s) => s.seatId)).toEqual(['B']);
    expect(result.room).toMatchObject({
      phase: 'racing',
      participants: [{ status: 'FORFEIT', endedAt: 16500 }, { status: null }],
    });
  });
  it('settles the result if a disconnected finisher reclaims after the opponent forfeits', () => {
    const finished = progress(fixture('racing'), 'A', 100, 6000).room;
    const opponentOffline = transition(finished, { type: 'disconnect', seatId: 'B' }, 6100).room;
    const bothOffline = transition(opponentOffline, { type: 'disconnect', seatId: 'A' }, 6200).room;
    const forfeited = fire(bothOffline, 'grace', 'B').room;
    expect(forfeited.phase).toBe('racing');
    const reclaimed = transition(forfeited, { type: 'reconnect', seatId: 'A' }, 21150);
    expect(reclaimed.room).toMatchObject({
      phase: 'results',
      results: {
        participants: [
          { status: 'FINISHED', result: 'WIN', durationMs: 5000 },
          { status: 'FORFEIT', result: 'LOSS' },
        ],
      },
    });
  });
  it.each(['leave', 'grace'] as const)(
    'abandons both forfeits via %s without persistence',
    (method) => {
      let room = fixture('racing');
      if (method === 'leave') room = transition(room, { type: 'leave', seatId: 'A' }, 1500).room;
      else {
        room = transition(room, { type: 'disconnect', seatId: 'A' }, 1500).room;
        room = transition(room, { type: 'disconnect', seatId: 'B' }, 1500).room;
        const result = fire(room, 'grace', 'A', 200000);
        expect(result.room.phase).toBe('closed');
        expect(result.effects.filter((e) => e.type === 'persist')).toEqual([]);
        expect(result.effects).toContainEqual({ type: 'close', reason: 'abandoned' });
        return;
      }
      const result = transition(room, { type: 'leave', seatId: 'B' }, 1600);
      expect(result.room.phase).toBe('closed');
      expect(result.effects).toContainEqual({ type: 'close', reason: 'abandoned' });
      expect(roomTimers(result.room)).toEqual([]);
    },
  );
  it('preserves a finished participant when they leave', () => {
    const finished = progress(fixture('racing'), 'A', 100, 1500).room;
    const left = transition(finished, { type: 'leave', seatId: 'A' }, 1600).room;
    const result = progress(left, 'B', 100, 1700).room;
    expect(result).toMatchObject({
      phase: 'results',
      results: {
        participants: [
          { status: 'FINISHED', result: 'WIN' },
          { status: 'FINISHED', result: 'LOSS' },
        ],
      },
    });
  });
});

describe('placement and results (§7.4)', () => {
  const cases: {
    name: string;
    a: 'finish' | 'dnf' | 'forfeit';
    b: 'finish' | 'dnf' | 'forfeit';
    aPosition: number;
    bPosition: number;
    aAt: number;
    bAt: number;
    expected: readonly string[];
  }[] = [
    {
      name: 'earlier finish wins',
      a: 'finish',
      b: 'finish',
      aPosition: 100,
      bPosition: 100,
      aAt: 2000,
      bAt: 3000,
      expected: ['WIN', 'LOSS'],
    },
    {
      name: 'later finish loses',
      a: 'finish',
      b: 'finish',
      aPosition: 100,
      bPosition: 100,
      aAt: 3000,
      bAt: 2000,
      expected: ['LOSS', 'WIN'],
    },
    {
      name: 'identical finish milliseconds draw',
      a: 'finish',
      b: 'finish',
      aPosition: 100,
      bPosition: 100,
      aAt: 2000,
      bAt: 2000,
      expected: ['DRAW', 'DRAW'],
    },
    {
      name: 'finish beats DNF',
      a: 'finish',
      b: 'dnf',
      aPosition: 100,
      bPosition: 99,
      aAt: 2000,
      bAt: 3000,
      expected: ['WIN', 'LOSS'],
    },
    {
      name: 'DNF loses to finish',
      a: 'dnf',
      b: 'finish',
      aPosition: 99,
      bPosition: 100,
      aAt: 2000,
      bAt: 3000,
      expected: ['LOSS', 'WIN'],
    },
    {
      name: 'DNF higher position wins',
      a: 'dnf',
      b: 'dnf',
      aPosition: 90,
      bPosition: 50,
      aAt: 2000,
      bAt: 3000,
      expected: ['WIN', 'LOSS'],
    },
    {
      name: 'DNF lower position loses',
      a: 'dnf',
      b: 'dnf',
      aPosition: 50,
      bPosition: 90,
      aAt: 2000,
      bAt: 3000,
      expected: ['LOSS', 'WIN'],
    },
    {
      name: 'equal DNF positions draw',
      a: 'dnf',
      b: 'dnf',
      aPosition: 50,
      bPosition: 50,
      aAt: 2000,
      bAt: 3000,
      expected: ['DRAW', 'DRAW'],
    },
    {
      name: 'zero-progress DNFs draw',
      a: 'dnf',
      b: 'dnf',
      aPosition: 0,
      bPosition: 0,
      aAt: 2000,
      bAt: 3000,
      expected: ['DRAW', 'DRAW'],
    },
    {
      name: 'forfeit loses to finish',
      a: 'forfeit',
      b: 'finish',
      aPosition: 80,
      bPosition: 100,
      aAt: 2000,
      bAt: 3000,
      expected: ['LOSS', 'WIN'],
    },
    {
      name: 'finish beats forfeit',
      a: 'finish',
      b: 'forfeit',
      aPosition: 100,
      bPosition: 80,
      aAt: 2000,
      bAt: 3000,
      expected: ['WIN', 'LOSS'],
    },
    {
      name: 'forfeit loses to a lower-position DNF',
      a: 'forfeit',
      b: 'dnf',
      aPosition: 80,
      bPosition: 0,
      aAt: 2000,
      bAt: 3000,
      expected: ['LOSS', 'WIN'],
    },
    {
      name: 'DNF beats higher-position forfeit',
      a: 'dnf',
      b: 'forfeit',
      aPosition: 0,
      bPosition: 80,
      aAt: 2000,
      bAt: 3000,
      expected: ['WIN', 'LOSS'],
    },
  ];
  it.each(cases)('$name', ({ a, b, aPosition, bPosition, aAt, bAt, expected }) => {
    let room = fixture('racing');
    const actions = [
      { id: 'A' as const, kind: a, position: aPosition, at: aAt },
      { id: 'B' as const, kind: b, position: bPosition, at: bAt },
    ].sort((x, y) => x.at - y.at);
    for (const action of actions) {
      room = progress(room, action.id, action.position, action.at).room;
      if (action.kind === 'forfeit')
        room = transition(room, { type: 'leave', seatId: action.id }, action.at).room;
    }
    if (room.phase === 'racing') room = fire(room, 'timeCap').room;
    if (room.phase !== 'results') throw new Error('Expected results');
    expect(room.results.participants.map((p) => p.result)).toEqual(expected);
    expect(room.results.participants.map((p) => p.place)).toEqual(
      expected.map((r) => (r === 'LOSS' ? 2 : 1)),
    );
    expect(room.results.raceId).toBeNull();
  });
  it('uses finish, cap and forfeit durations for scoring and records final samples', () => {
    let room = progress(fixture('racing'), 'A', 40, 1500).room;
    room = transition(room, { type: 'leave', seatId: 'A' }, 2000).room;
    room = progress(room, 'B', 20, 2500).room;
    room = fire(room, 'timeCap', undefined, 200000).room;
    if (room.phase !== 'results') throw new Error('Expected results');
    expect(room.results.participants[0]).toMatchObject({
      durationMs: 1000,
      wpm: wpm(40, 1000),
      accuracy: 0.8,
      wpmSamples: [
        { t: 0, wpm: 0 },
        { t: 1, wpm: wpm(40, 1000) },
      ],
    });
    expect(room.results.participants[1]).toMatchObject({
      durationMs: DEFAULT_RACE_TIMINGS.raceTimeCapMs,
      wpm: wpm(20, DEFAULT_RACE_TIMINGS.raceTimeCapMs),
    });
  });
  it('keeps racing after one finish, then persists once only for registered races', () => {
    const room = fixture('racing');
    if (room.phase !== 'racing') throw new Error('Expected race');
    const registered: Room = {
      ...room,
      participants: [{ ...room.participants[0], seat: seat('A', 'user') }, room.participants[1]],
    };
    const first = progress(registered, 'A', 100, 2000);
    expect(first.room.phase).toBe('racing');
    expect(first.effects.some((e) => e.type === 'persist')).toBe(false);
    const second = progress(first.room, 'B', 100, 3000);
    expect(second.effects.filter((e) => e.type === 'persist')).toEqual([
      { type: 'persist', room: second.room },
    ]);
    expect(progress(second.room, 'B', 100, 3100).effects).toEqual([]);
    const guests = progress(progress(room, 'A', 100, 2000).room, 'B', 100, 3000);
    expect(guests.effects.some((e) => e.type === 'persist')).toBe(false);
  });
  it('rejects late finishes at and after the cap, even before its callback', () => {
    for (const at of [181000, 181001]) {
      const result = progress(fixture('racing'), 'A', 100, at);
      expect(result.room).toMatchObject({
        phase: 'results',
        results: { participants: [{ status: 'DNF', durationMs: 180000 }, { status: 'DNF' }] },
      });
    }
  });
  it('ignores progress from a finished player and allows accepted backspacing', () => {
    const finished = progress(fixture('racing'), 'A', 100, 2000).room;
    expect(progress(finished, 'A', 20, 2100).room).toBe(finished);
    const first = progress(fixture('racing'), 'A', 50, 1500).room;
    const result = transition(
      first,
      {
        type: 'progress',
        seatId: 'A',
        progress: { position: 40, totalKeystrokes: 65, errorKeystrokes: 10 },
        wpmSamples: [],
      },
      1600,
    );
    expect(result.room).toMatchObject({ participants: [{ progress: { position: 40 } }, {}] });
    expect(result.effects).toEqual([]);
  });
});

describe('rematch and room expiration', () => {
  it('requires both requests and a different passage, then resets race data', () => {
    const original = fixture('results');
    const first = transition(
      original,
      { type: 'rematch', seatId: 'A', passage: otherPassage },
      1500,
    ).room;
    expect(first).toMatchObject({ phase: 'results', rematchRequestedBy: ['A'] });
    expect(
      transition(first, { type: 'rematch', seatId: 'A', passage: otherPassage }, 1600).room,
    ).toBe(first);
    expect(transition(first, { type: 'rematch', seatId: 'B', passage }, 1600).room).toBe(first);
    const second = transition(
      first,
      { type: 'rematch', seatId: 'B', passage: otherPassage },
      1600,
    ).room;
    expect(second).toMatchObject({
      phase: 'countdown',
      passage: otherPassage,
      round: 1,
      startsAt: 4600,
    });
    expect(second).not.toHaveProperty('results');
    const race = fire(second, 'countdown').room;
    expect(race).toMatchObject({
      phase: 'racing',
      participants: [{ status: null, progress: { position: 0 }, wpmSamples: [] }, { status: null }],
    });
    expect(
      transition(race, { type: 'timer', timer: { kind: 'timeCap', at: 181000, round: 0 } }, 5000)
        .room,
    ).toBe(race);
  });
  it.each(['waiting', 'lobby', 'results'] as const)(
    'expires idle %s rooms exactly at the deadline',
    (phase) => {
      const room = fixture(phase);
      const t = timer(room, 'idle');
      expect(fire(room, 'idle', undefined, t.at - 1).room).toBe(room);
      const result = fire(room, 'idle');
      expect(result.room.phase).toBe('closed');
      expect(result.effects).toContainEqual({ type: 'close', reason: 'idle' });
    },
  );
  it('expires empty rooms after 60s and invalidates that timer when someone joins', () => {
    const room = createRoom('ABC234', 1000);
    expect(fire(room, 'empty').effects).toContainEqual({ type: 'close', reason: 'empty' });
    const joined = transition(room, { type: 'join', seat: seat('A') }, 1500).room;
    expect(transition(joined, { type: 'timer', timer: timer(room, 'empty') }, 61000).room).toBe(
      joined,
    );
    const empty = transition(joined, { type: 'leave', seatId: 'A' }, 62000).room;
    expect(timer(empty, 'empty').at).toBe(62000 + EMPTY_ROOM_TTL_MS);
  });
  it('does not expire active countdowns or races due to idle timers', () => {
    for (const phase of ['countdown', 'racing'] as const)
      expect(roomTimers(fixture(phase)).some((t) => t.kind === 'idle')).toBe(false);
  });
});

describe('phase/event matrix and purity', () => {
  const events: RoomEvent[] = [
    { type: 'join', seat: seat('B') },
    { type: 'leave', seatId: 'A' },
    { type: 'disconnect', seatId: 'A' },
    { type: 'reconnect', seatId: 'A' },
    { type: 'ready', seatId: 'A', ready: true, passage },
    { type: 'rematch', seatId: 'A', passage: otherPassage },
    {
      type: 'progress',
      seatId: 'A',
      progress: { position: 10, totalKeystrokes: 10, errorKeystrokes: 0 },
      wpmSamples: [],
    },
    ...(['countdown', 'timeCap', 'sample', 'idle', 'empty', 'grace'] as const).map(
      (kind): RoomEvent => ({
        type: 'timer',
        timer: { kind, at: 1500, round: 99 },
      }),
    ),
  ];
  const allowed: Record<Room['phase'], readonly RoomEvent['type'][]> = {
    waiting: ['join', 'leave', 'disconnect'],
    lobby: ['leave', 'disconnect', 'ready'],
    countdown: ['leave', 'disconnect'],
    racing: ['leave', 'disconnect', 'progress'],
    results: ['leave', 'disconnect', 'rematch'],
    closed: [],
  };
  for (const phase of ['waiting', 'lobby', 'countdown', 'racing', 'results', 'closed'] as const) {
    it.each(events.map((event, i) => ({ event, label: `${event.type}-${i}` })))(
      `${phase} × $label is deterministic and immutable`,
      ({ event }) => {
        const room = fixture(phase);
        const before = structuredClone(room);
        const eventBefore = structuredClone(event);
        freeze(room);
        freeze(event);
        const result = transition(room, event, 1500);
        expect(transition(room, event, 1500)).toEqual(result);
        expect(room).toEqual(before);
        expect(event).toEqual(eventBefore);
        if (!allowed[phase].includes(event.type)) expect(result).toEqual({ room, effects: [] });
        else expect(result.room).not.toBe(room);
      },
    );
  }
  it('ignores unseated players and disconnected player commands', () => {
    const missing = { ...fixture('waiting'), seats: [] };
    const disconnected = transition(
      fixture('lobby'),
      { type: 'disconnect', seatId: 'A' },
      1400,
    ).room;
    for (const event of events) {
      if ('seatId' in event) expect(transition(missing, event, 1500).room).toBe(missing);
      if (event.type === 'ready' || event.type === 'rematch' || event.type === 'progress')
        expect(transition(disconnected, event, 1500).room).toBe(disconnected);
    }
  });
});

describe('deadline ordering and repeated actions', () => {
  it('can un-ready in the lobby and ignores duplicate ready commands', () => {
    const initial = fixture('lobby');
    const ready: RoomEvent = { type: 'ready', seatId: 'A', ready: true, passage };
    const first = transition(initial, ready, 1500).room;
    expect(transition(first, ready, 1600).room).toBe(first);
    const reset = transition(first, { ...ready, ready: false }, 1700).room;
    expect(reset.phase).toBe('lobby');
    expect(reset.seats[0]?.ready).toBe(false);
  });
  it('starts a countdown before expiring grace that ends during the race', () => {
    const disconnected = transition(
      fixture('countdown'),
      { type: 'disconnect', seatId: 'A' },
      1500,
    ).room;
    const result = fire(disconnected, 'grace', 'A');
    expect(result.room).toMatchObject({
      phase: 'racing',
      startedAt: 2000,
      participants: [{ status: 'FORFEIT', endedAt: 16500 }, { status: null }],
    });
    expect(result.room.seats.map((s) => s.seatId)).toEqual(['B']);
  });
  it('does not let a previous disconnect timer expire a new grace period', () => {
    const first = transition(fixture('racing'), { type: 'disconnect', seatId: 'A' }, 1500).room;
    const connected = transition(first, { type: 'reconnect', seatId: 'A' }, 1600).room;
    const second = transition(connected, { type: 'disconnect', seatId: 'A' }, 1700).room;
    expect(
      transition(second, { type: 'timer', timer: timer(first, 'grace', 'A') }, 16500).room,
    ).toMatchObject({
      phase: 'racing',
      seats: second.seats,
      participants: [{ status: null }, { status: null }],
    });
    expect(fire(second, 'grace', 'A').room).toMatchObject({
      participants: [{ status: 'FORFEIT', endedAt: 16700 }, {}],
    });
  });
  it('lets a zero-progress opponent win after a forfeit but prevents a one-seat rematch', () => {
    const left = transition(fixture('racing'), { type: 'leave', seatId: 'A' }, 1500).room;
    const result = fire(left, 'timeCap').room;
    expect(result).toMatchObject({
      phase: 'results',
      results: {
        participants: [{ result: 'LOSS' }, { result: 'WIN', status: 'DNF', accuracy: 1 }],
      },
    });
    expect(
      transition(result, { type: 'rematch', seatId: 'B', passage: otherPassage }, 181001).room,
    ).toBe(result);
  });
  it('rejects progress timestamped before race start', () => {
    const room = fixture('racing');
    expect(progress(room, 'A', 100, 999).room).toBe(room);
  });
  it('invalidates the old idle timer after activity', () => {
    const room = fixture('lobby');
    const active = transition(
      room,
      { type: 'ready', seatId: 'A', ready: true, passage },
      1500,
    ).room;
    expect(transition(active, { type: 'timer', timer: timer(room, 'idle') }, 601000).room).toBe(
      active,
    );
    expect(fire(active, 'idle').room.phase).toBe('closed');
  });
});
