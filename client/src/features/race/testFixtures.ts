import type {
  JoinedRoom,
  PassageDTO,
  ParticipantResult,
  Result,
  RoomSnapshot,
  RoomSnapshotOf,
  SeatView,
} from '@keyclashr/shared';
import { vi } from 'vitest';
import type { RaceTransport, TransportHandlers } from './transport';

/** Test-only builders for rooms and a controllable fake transport. */

export const SERVER_NOW = 1_000_000;
export const CODE = 'ABCD23';

export const PASSAGE: PassageDTO = {
  id: '11111111-1111-4111-8111-111111111111',
  text: 'the cat sat',
  source: 'KeyClashr team',
  difficulty: 'EASY',
  charCount: 11,
};

export const seat = (overrides: Partial<SeatView> & Pick<SeatView, 'seatId'>): SeatView => ({
  displayName: overrides.seatId === 'A' ? 'kim' : 'lee',
  isGuest: true,
  ready: false,
  connection: 'connected',
  graceEndsAt: null,
  ...overrides,
});

const base = (seats: SeatView[]) => ({ code: CODE, seats, serverNow: SERVER_NOW });

export const waitingRoom = (): RoomSnapshotOf<'waiting'> => ({
  ...base([seat({ seatId: 'A' })]),
  phase: 'waiting',
});

export const lobbyRoom = (seats: SeatView[] = [seat({ seatId: 'A' }), seat({ seatId: 'B' })]) => ({
  ...base(seats),
  phase: 'lobby' as const,
});

export const countdownRoom = (startsAt = SERVER_NOW + 3000): RoomSnapshotOf<'countdown'> => ({
  ...base([seat({ seatId: 'A', ready: true }), seat({ seatId: 'B', ready: true })]),
  phase: 'countdown',
  passage: PASSAGE,
  startsAt,
});

export const racingRoom = (
  progress: RoomSnapshotOf<'racing'>['progress'] = {},
  seats: SeatView[] = [seat({ seatId: 'A' }), seat({ seatId: 'B' })],
): RoomSnapshotOf<'racing'> => ({
  ...base(seats),
  phase: 'racing',
  passage: PASSAGE,
  startedAt: SERVER_NOW,
  endsAt: SERVER_NOW + 180_000,
  progress,
});

export const participant = (
  overrides: Partial<ParticipantResult> & Pick<ParticipantResult, 'seatId'>,
): ParticipantResult => ({
  displayName: overrides.seatId === 'A' ? 'kim' : 'lee',
  isGuest: true,
  place: overrides.seatId === 'A' ? 1 : 2,
  result: overrides.seatId === 'A' ? 'WIN' : 'LOSS',
  status: 'FINISHED',
  wpm: 61.6,
  accuracy: 0.9734,
  durationMs: 21_440,
  wpmSamples: [],
  ...overrides,
});

export const resultsRoom = (
  overrides: Partial<RoomSnapshotOf<'results'>> = {},
): RoomSnapshotOf<'results'> => ({
  ...base([seat({ seatId: 'A' }), seat({ seatId: 'B' })]),
  phase: 'results',
  passage: PASSAGE,
  results: {
    raceId: null,
    participants: [participant({ seatId: 'B' }), participant({ seatId: 'A' })],
  },
  rematchRequestedBy: [],
  ...overrides,
});

export const joined = (
  room: RoomSnapshot = waitingRoom(),
  seatId: 'A' | 'B' = 'A',
): JoinedRoom => ({
  seatId,
  seatToken: `token-${seatId}`,
  room,
});

type Reply = Result<JoinedRoom>;

/** A fake transport. `emit` fires server events; replies are queued per call. */
export function createFakeTransport() {
  let handlers: TransportHandlers | null = null;
  const joinReplies: Reply[] = [];
  const createReplies: Reply[] = [];
  const next = (queue: Reply[]): Promise<Reply> => {
    const reply = queue.shift();
    return reply ? Promise.resolve(reply) : new Promise<Reply>(() => undefined);
  };

  const transport = {
    connect: vi.fn<RaceTransport['connect']>(() => Promise.resolve()),
    disconnect: vi.fn<RaceTransport['disconnect']>(),
    createRoom: vi.fn<RaceTransport['createRoom']>(() => next(createReplies)),
    joinRoom: vi.fn<RaceTransport['joinRoom']>(() => next(joinReplies)),
    leaveRoom: vi.fn<RaceTransport['leaveRoom']>(),
    setReady: vi.fn<RaceTransport['setReady']>(),
    sendProgress: vi.fn<RaceTransport['sendProgress']>(),
    requestRematch: vi.fn<RaceTransport['requestRematch']>(),
    subscribe: vi.fn<RaceTransport['subscribe']>((h) => {
      handlers = h;
      return () => {
        handlers = null;
      };
    }),
  } satisfies RaceTransport;

  return {
    transport,
    /** Queue the reply for the next `joinRoom` call. Unqueued calls never resolve. */
    replyToJoin: (reply: Reply) => joinReplies.push(reply),
    replyToCreate: (reply: Reply) => createReplies.push(reply),
    /** The store's handlers, for firing server events. */
    server: (): TransportHandlers => {
      if (!handlers) throw new Error('the store has not subscribed yet');
      return handlers;
    },
  };
}
