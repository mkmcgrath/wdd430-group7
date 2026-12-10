import { DEFAULT_RACE_TIMINGS, type PassageDTO, type SeatId } from '@keyclashr/shared';
import {
  createRoom,
  roomTimers,
  transition,
  type Room,
  type RoomEffect,
} from '../realtime/roomMachine.js';

export type DuelPlayer = { displayName: string; userId: string | null };
export type CompletedRoom = Extract<Room, { phase: 'results' }>;

const COUNTDOWN_MS = 100;

/**
 * Plays a duel through the real room machine: both join and ready up, A finishes the
 * passage after `aMs` and B after `bMs` (both measured from the race start).
 * Returns the `results` room and every effect emitted on the way.
 */
export function playDuel(
  passage: PassageDTO,
  a: DuelPlayer,
  b: DuelPlayer,
  { aMs = 20_000, bMs = 25_000, startAt = 1_000_000 } = {},
): { room: CompletedRoom; effects: RoomEffect[] } {
  const effects: RoomEffect[] = [];
  let room = createRoom('ABCDEF', startAt, { ...DEFAULT_RACE_TIMINGS, countdownMs: COUNTDOWN_MS });
  const step = (event: Parameters<typeof transition>[1], now: number) => {
    const next = transition(room, event, now);
    room = next.room;
    effects.push(...next.effects);
  };
  const join = (seatId: SeatId, player: DuelPlayer) => {
    step(
      {
        type: 'join',
        seat: {
          seatId,
          displayName: player.displayName,
          userId: player.userId,
          isGuest: player.userId === null,
          ready: false,
          connection: 'connected',
          graceEndsAt: null,
        },
      },
      startAt,
    );
  };
  join('A', a);
  join('B', b);
  step({ type: 'ready', seatId: 'A', ready: true, passage }, startAt);
  step({ type: 'ready', seatId: 'B', ready: true, passage }, startAt);
  const raceStart = startAt + COUNTDOWN_MS;
  // Fire every deadline up to `to` (countdown, 1 s samples), as RoomManager's timers would.
  const advance = (to: number) => {
    for (;;) {
      const due = roomTimers(room)
        .filter((t) => t.at <= to)
        .sort((x, y) => x.at - y.at)[0];
      if (!due) return;
      step({ type: 'timer', timer: due }, due.at);
    }
  };
  const finish = (seatId: SeatId, atMs: number, errors: number) => {
    advance(raceStart + atMs - 1);
    const live = room.phase === 'racing' ? room : null;
    const participant = live?.participants.find((p) => p.seat.seatId === seatId);
    if (!participant) throw new Error(`Seat ${seatId} is not racing`);
    step(
      {
        type: 'progress',
        seatId,
        progress: {
          position: passage.charCount,
          totalKeystrokes: passage.charCount + errors,
          errorKeystrokes: errors,
        },
        wpmSamples: participant.wpmSamples,
      },
      raceStart + atMs,
    );
  };
  const order: [SeatId, number, number][] = [
    ['A', aMs, 3],
    ['B', bMs, 7],
  ];
  order.sort((x, y) => x[1] - y[1]);
  for (const [seatId, atMs, errors] of order) finish(seatId, atMs, errors);
  if (room.phase !== 'results') throw new Error(`Expected results, got ${room.phase}`);
  return { room, effects };
}
