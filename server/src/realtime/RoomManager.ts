import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  DEFAULT_RACE_TIMINGS,
  PLAUSIBILITY_FLAG_THRESHOLD,
  wpm,
  type ProgressPayload,
  MAX_ROOMS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  SEAT_IDS,
  err,
  ok,
  type JoinedRoom,
  type PassageDTO,
  type RaceTimings,
  type Result,
  type RoomJoinPayload,
  type SeatId,
} from '@keyclashr/shared';
import type { Logger } from '../logger.js';
import {
  canJoinOpenSeat,
  createRoom,
  roomTimers,
  transition,
  type Room,
  type RoomEvent,
  type RoomTimer,
} from './roomMachine.js';
import type { SelectPassage } from './passages.js';
import { validateProgress } from './progress.js';
import { snapshot } from './snapshot.js';
import type { RoomServer, RoomSocket } from './types.js';

type Binding = { token: string; socketId: string | null; revision: number };
type Entry = {
  room: Room;
  bindings: Map<SeatId, Binding>;
  timers: Map<string, ReturnType<typeof setTimeout>>;
  epoch: number;
  passage: Promise<PassageDTO> | null;
  rematchLookup: Promise<PassageDTO> | null;
  plausibilityFailures: Map<SeatId, number>;
};
export type RoomManagerOptions = {
  logger: Logger;
  selectPassage: SelectPassage;
  timings?: RaceTimings;
  now?: () => number;
  /** Saves a finished duel and resolves its `raceId` (T-B-6, `races/raceService.ts`). */
  onCompleted?: (room: Extract<Room, { phase: 'results' }>) => Promise<string>;
};
const channel = (code: string) => `room:${code}`;
const timerKey = (timer: RoomTimer) =>
  `${timer.kind}:${timer.seatId ?? ''}:${timer.round}:${timer.at}`;
export function generateRoomCode(): string {
  return Array.from({ length: ROOM_CODE_LENGTH }, () =>
    ROOM_CODE_ALPHABET.charAt(randomInt(ROOM_CODE_ALPHABET.length)),
  ).join('');
}
export function matchesSeatToken(token: string, expected: string): boolean {
  const actual = Buffer.from(token);
  const saved = Buffer.from(expected);
  return actual.length === saved.length && timingSafeEqual(actual, saved);
}

/** Owns I/O and secrets; roomMachine remains the sole owner of phase transitions. */
export class RoomManager {
  private readonly rooms = new Map<string, Entry>();
  private readonly now: () => number;
  private readonly timings: RaceTimings;
  private stopped = false;

  constructor(
    private readonly io: RoomServer,
    private readonly options: RoomManagerOptions,
  ) {
    this.now = options.now ?? Date.now;
    this.timings = options.timings ?? DEFAULT_RACE_TIMINGS;
  }

  create(socket: RoomSocket, displayName: string): Result<JoinedRoom> {
    if (this.stopped || this.rooms.size >= MAX_ROOMS)
      return err('SERVER_BUSY', 'The server is full. Try again later');
    if (socket.data.roomCode !== null)
      return err('ALREADY_IN_ROOM', 'Leave your current room first');
    const now = this.now();
    let code = generateRoomCode();
    while (this.rooms.has(code)) code = generateRoomCode();
    const entry: Entry = {
      room: createRoom(code, now, this.timings),
      bindings: new Map(),
      timers: new Map(),
      epoch: 0,
      passage: null,
      rematchLookup: null,
      plausibilityFailures: new Map(),
    };
    this.rooms.set(code, entry);
    for (const timer of roomTimers(entry.room)) this.schedule(entry, timer);
    return this.takeSeat(entry, socket, 'A', displayName, now);
  }

  join(
    socket: RoomSocket,
    payload: RoomJoinPayload,
    displayName: string | null,
  ): Result<JoinedRoom> {
    const entry = this.rooms.get(payload.code);
    if (!entry || this.stopped)
      return err('ROOM_NOT_FOUND', "This room doesn't exist or has expired");
    const now = this.now();
    this.refresh(entry, now);
    if (!this.rooms.has(payload.code))
      return err('ROOM_NOT_FOUND', "This room doesn't exist or has expired");
    if (socket.data.roomCode !== null && socket.data.roomCode !== payload.code)
      return err('ALREADY_IN_ROOM', 'Leave your current room first');
    if (payload.seatToken !== undefined) {
      const found = [...entry.bindings].find(([, binding]) =>
        matchesSeatToken(payload.seatToken ?? '', binding.token),
      );
      if (!found) return err('INVALID_SEAT_TOKEN', 'This seat token is invalid or has expired');
      const [seatId, binding] = found;
      // A socket cannot abandon another seat by reclaiming a different one.
      if (socket.data.seatId !== null && socket.data.seatId !== seatId)
        return err('ALREADY_IN_ROOM', 'Leave your current room first');
      if (binding.socketId && binding.socketId !== socket.id)
        this.detach(binding.socketId, entry.room.code);
      binding.socketId = socket.id;
      binding.revision++;
      this.attach(socket, entry.room.code, seatId);
      this.apply(entry, { type: 'reconnect', seatId }, now);
      return this.joined(entry, socket, seatId, binding.token, now);
    }
    if (
      socket.data.roomCode !== null ||
      (socket.data.userId !== null && entry.room.seats.some((s) => s.userId === socket.data.userId))
    )
      return err('ALREADY_IN_ROOM', "You're already in this room in another tab");
    if (entry.room.phase === 'countdown' || entry.room.phase === 'racing')
      return err('RACE_IN_PROGRESS', 'A race is in progress in this room');
    const seatId = SEAT_IDS.find((id) => !entry.bindings.has(id));
    if (!canJoinOpenSeat(entry.room) || !seatId)
      return err('ROOM_FULL', 'This race already has two players');
    if (!displayName) return err('INVALID_PAYLOAD', 'A nickname is required for guests');
    return this.takeSeat(entry, socket, seatId, displayName, now);
  }

  leave(socket: RoomSocket): void {
    const membership = this.membership(socket);
    if (!membership) return;
    const { entry, seatId } = membership;
    this.detach(socket.id, entry.room.code);
    entry.epoch++;
    this.apply(entry, { type: 'leave', seatId }, this.now());
  }

  disconnect(socket: RoomSocket): void {
    const membership = this.membership(socket);
    if (!membership) return;
    membership.binding.socketId = null;
    membership.binding.revision++;
    this.apply(membership.entry, { type: 'disconnect', seatId: membership.seatId }, this.now());
  }

  async ready(socket: RoomSocket, ready: boolean): Promise<void> {
    const membership = this.membership(socket);
    if (!membership) {
      socket.emit('server:error', { code: 'NOT_IN_ROOM', message: 'Join a room first' });
      return;
    }
    const { entry, seatId, binding } = membership;
    const now = this.now();
    this.refresh(entry, now);
    if (!this.membership(socket)) return;
    const revision = ++binding.revision;
    if (!ready) {
      if (entry.room.phase === 'countdown') entry.epoch++;
      this.apply(entry, { type: 'ready', seatId, ready: false }, now);
      return;
    }
    if (entry.room.phase !== 'lobby' || entry.room.seats.find((s) => s.seatId === seatId)?.ready)
      return;
    const epoch = entry.epoch;
    // Share one lookup between concurrent ready commands. A failure is retryable.
    entry.passage ??= this.options.selectPassage().catch((error: unknown) => {
      entry.passage = null;
      throw error;
    });
    try {
      const passage = await entry.passage;
      if (!socket.connected || this.stopped || this.rooms.get(entry.room.code) !== entry) return;
      // Passage selection can outlive a deadline; begin a new atomic command.
      const readyAt = this.now();
      this.refresh(entry, readyAt);
      const current = this.membership(socket);
      if (
        current?.binding !== binding ||
        binding.revision !== revision ||
        entry.epoch !== epoch ||
        current.entry.room.phase !== 'lobby'
      )
        return;
      this.apply(entry, { type: 'ready', seatId, ready: true, passage }, readyAt);
    } catch {
      this.options.logger.error('room passage lookup failed');
      if (
        socket.connected &&
        this.membership(socket)?.binding === binding &&
        binding.revision === revision
      )
        socket.emit('server:error', {
          code: 'INTERNAL',
          message: 'Unable to start the race. Try again',
        });
    }
  }

  async rematch(socket: RoomSocket): Promise<void> {
    const membership = this.membership(socket);
    if (!membership) return;
    const { entry, seatId, binding } = membership;
    const now = this.now();
    this.refresh(entry, now);
    const room = entry.room;
    if (
      room.phase !== 'results' ||
      room.seats.length !== 2 ||
      room.rematchRequestedBy.includes(seatId)
    )
      return;

    if (room.rematchRequestedBy.length === 0) {
      this.apply(entry, { type: 'rematch', seatId }, now);
      return;
    }

    const revision = binding.revision;
    const lookup = (entry.rematchLookup ??= this.options.selectPassage(room.passage.id));
    try {
      const passage = await lookup;
      if (this.rooms.get(room.code) !== entry) return;
      const readyAt = this.now();
      this.refresh(entry, readyAt);
      const current = this.membership(socket);
      if (
        current?.binding !== binding ||
        binding.revision !== revision ||
        current.entry.room.phase !== 'results' ||
        current.entry.room.round !== room.round ||
        current.entry.room.seats.length !== 2
      )
        return;

      if (passage.id === room.passage.id) throw new Error('Rematch passage must be different');
      this.apply(entry, { type: 'rematch', seatId, passage }, readyAt);
      // Preserve the new passage if the rematch countdown is cancelled.
      entry.passage = lookup;
    } catch {
      this.options.logger.error('rematch passage lookup failed');
      if (this.membership(socket)?.binding === binding && binding.revision === revision) {
        socket.emit('server:error', {
          code: 'INTERNAL',
          message: 'Unable to start a rematch. Try again',
        });
      }
    } finally {
      if (entry.rematchLookup === lookup) entry.rematchLookup = null;
    }
  }

  progress(socket: RoomSocket, payload: ProgressPayload): void {
    const membership = this.membership(socket);
    if (!membership) return;
    const { entry, seatId, binding } = membership;
    const now = this.now();
    this.refresh(entry, now);
    if (this.membership(socket)?.binding !== binding || entry.room.phase !== 'racing') return;
    const participant = entry.room.participants.find((p) => p.seat.seatId === seatId);
    if (!participant || participant.status !== null) return;
    const elapsed = now - entry.room.startedAt;
    const rejection = validateProgress(
      payload,
      participant.progress,
      entry.room.passage.charCount,
      elapsed,
    );
    if (rejection === 'implausible') {
      const failures = (entry.plausibilityFailures.get(seatId) ?? 0) + 1;
      entry.plausibilityFailures.set(seatId, failures);
      this.options.logger.warn(
        {
          code: entry.room.code,
          seatId,
          failures,
          flagged: failures >= PLAUSIBILITY_FLAG_THRESHOLD,
        },
        'implausible race progress',
      );
      return;
    }
    if (rejection) {
      socket.emit('server:error', { code: 'INVALID_PAYLOAD', message: 'Invalid progress update' });
      return;
    }
    const finished = payload.position === entry.room.passage.charCount;
    // Relay the accepted terminal update before the results snapshot.
    this.io.to(channel(entry.room.code)).emit('race:progress', {
      seatId,
      position: payload.position,
      wpm: wpm(payload.position, elapsed),
      finished,
    });
    this.apply(
      entry,
      { type: 'progress', seatId, progress: payload, wpmSamples: participant.wpmSamples },
      now,
    );
  }

  close(): void {
    this.stopped = true;
    for (const entry of this.rooms.values()) this.remove(entry);
  }

  private membership(
    socket: RoomSocket,
  ): { entry: Entry; seatId: SeatId; binding: Binding } | null {
    const { roomCode, seatId } = socket.data;
    if (roomCode === null || seatId === null) return null;
    const entry = this.rooms.get(roomCode);
    const binding = entry?.bindings.get(seatId);
    return entry && binding?.socketId === socket.id ? { entry, seatId, binding } : null;
  }

  private takeSeat(
    entry: Entry,
    socket: RoomSocket,
    seatId: SeatId,
    displayName: string,
    now: number,
  ): Result<JoinedRoom> {
    const token = randomBytes(24).toString('base64url');
    entry.bindings.set(seatId, { token, socketId: socket.id, revision: 0 });
    entry.epoch++;
    this.attach(socket, entry.room.code, seatId);
    this.apply(
      entry,
      {
        type: 'join',
        seat: {
          seatId,
          displayName,
          userId: socket.data.userId,
          isGuest: socket.data.userId === null,
          ready: false,
          connection: 'connected',
          graceEndsAt: null,
        },
      },
      now,
    );
    return this.joined(entry, socket, seatId, token, now);
  }

  private joined(
    entry: Entry,
    socket: RoomSocket,
    seatId: SeatId,
    seatToken: string,
    now: number,
  ): Result<JoinedRoom> {
    if (this.rooms.get(entry.room.code) !== entry || entry.room.phase === 'closed')
      return err('ROOM_NOT_FOUND', "This room doesn't exist or has expired");
    if (
      this.membership(socket)?.seatId !== seatId ||
      !entry.room.seats.some((seat) => seat.seatId === seatId)
    )
      return err('NOT_IN_ROOM', 'The seat could not be assigned. Please rejoin');
    const resumeProgress =
      entry.room.phase === 'racing'
        ? entry.room.participants.find((p) => p.seat.seatId === seatId)?.progress
        : undefined;
    return ok({
      seatId,
      seatToken,
      room: snapshot(entry.room, now),
      ...(resumeProgress && { resumeProgress }),
    });
  }

  private attach(socket: RoomSocket, code: string, seatId: SeatId): void {
    socket.data.roomCode = code;
    socket.data.seatId = seatId;
    // This server uses Socket.IO's synchronous, in-memory adapter (§9).
    void socket.join(channel(code));
  }

  private detach(socketId: string, code: string): void {
    const socket = this.io.sockets.sockets.get(socketId);
    if (!socket) return;
    void socket.leave(channel(code));
    if (socket.data.roomCode === code) {
      socket.data.roomCode = null;
      socket.data.seatId = null;
    }
  }

  private refresh(entry: Entry, now: number): void {
    const due = roomTimers(entry.room).find((timer) => timer.at <= now);
    if (due) this.apply(entry, { type: 'timer', timer: due }, now);
  }

  private apply(entry: Entry, event: RoomEvent, now: number): void {
    const result = transition(entry.room, event, now);
    if (entry.room.round !== result.room.round) entry.plausibilityFailures.clear();
    entry.room = result.room;
    for (const [seatId, binding] of entry.bindings) {
      if (!entry.room.seats.some((seat) => seat.seatId === seatId)) {
        if (binding.socketId) this.detach(binding.socketId, entry.room.code);
        entry.bindings.delete(seatId);
        entry.epoch++;
      }
    }
    for (const effect of result.effects) {
      switch (effect.type) {
        case 'schedule':
          this.schedule(entry, effect.timer);
          break;
        case 'cancel': {
          const key = timerKey(effect.timer);
          clearTimeout(entry.timers.get(key));
          entry.timers.delete(key);
          break;
        }
        case 'broadcast':
          if (entry.room.phase !== 'closed')
            this.io.to(channel(entry.room.code)).emit('room:state', snapshot(entry.room, now));
          break;
        case 'close':
          this.remove(entry);
          break;
        case 'persist':
          if (this.options.onCompleted) this.persist(entry, effect.room, this.options.onCompleted);
          else this.options.logger.warn('race persistence is not configured');
          break;
      }
    }
  }

  /**
   * Results are broadcast at once with `raceId: null`; once the save resolves, the id is
   * added and the results re-broadcast (FR-RES-5). On failure they stay unsaved (NFR-REL-3).
   */
  private persist(
    entry: Entry,
    completed: Extract<Room, { phase: 'results' }>,
    save: NonNullable<RoomManagerOptions['onCompleted']>,
  ): void {
    save(completed).then(
      (raceId) => {
        const room = entry.room;
        // Skip if the room closed, or moved on (e.g. a rematch) while the write ran.
        if (
          this.rooms.get(room.code) !== entry ||
          room.phase !== 'results' ||
          room.round !== completed.round
        )
          return;
        entry.room = { ...room, results: { ...room.results, raceId } };
        this.io.to(channel(room.code)).emit('room:state', snapshot(entry.room, this.now()));
      },
      (error: unknown) => {
        this.options.logger.error(
          { code: completed.code, err: error instanceof Error ? error.message : 'unknown' },
          'race persistence failed',
        );
      },
    );
  }

  private schedule(entry: Entry, timer: RoomTimer): void {
    const key = timerKey(timer);
    clearTimeout(entry.timers.get(key));
    const handle = setTimeout(
      () => {
        // A cancelled/replaced callback must not remove the current timer.
        if (entry.timers.get(key) !== handle) return;
        entry.timers.delete(key);
        if (this.rooms.get(entry.room.code) !== entry || this.stopped) return;
        const now = this.now();
        // Node timers can fire before the wall-clock deadline (or the clock can
        // move backwards). The pure machine ignores early events, so re-arm here.
        if (now < timer.at) {
          this.schedule(entry, timer);
          return;
        }
        this.apply(entry, { type: 'timer', timer }, now);
      },
      Math.max(0, timer.at - this.now()),
    );
    handle.unref();
    entry.timers.set(key, handle);
  }

  private remove(entry: Entry): void {
    for (const timer of entry.timers.values()) clearTimeout(timer);
    entry.timers.clear();
    for (const binding of entry.bindings.values())
      if (binding.socketId) {
        const socket = this.io.sockets.sockets.get(binding.socketId);
        socket?.emit('server:error', { code: 'ROOM_NOT_FOUND', message: 'This room has expired' });
        this.detach(binding.socketId, entry.room.code);
      }
    entry.bindings.clear();
    this.rooms.delete(entry.room.code);
  }
}
