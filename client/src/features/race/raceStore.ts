import type {
  ErrorCode,
  JoinedRoom,
  ProgressPayload,
  Result,
  RoomPhase,
  RoomSnapshot,
  SeatId,
} from '@keyclashr/shared';
import { createStore, useStore, type StoreApi } from 'zustand';
import { getSocket } from '../../lib/socket';
import { clearSeatToken, loadNickname, loadSeatToken, saveSeatToken } from '../../lib/storage';
import {
  createSocketTransport,
  type RaceTransport,
  type ServerNotice,
  type TransportHandlers,
} from './transport';

/** §8.2. The phase inside `inRoom` always comes from the server's snapshot. */
export type RaceClientState =
  | { status: 'idle' }
  | { status: 'connecting'; code: string }
  | { status: 'joinError'; code: string; error: ErrorCode }
  | {
      status: 'inRoom';
      code: string;
      seatId: SeatId;
      room: RoomSnapshot;
      connection: 'online' | 'reconnecting';
      /** `snapshot.serverNow − Date.now()`. Timers use `Date.now() + clockOffsetMs`. */
      clockOffsetMs: number;
      resume?: { startedAt: number; generation: number; progress: ProgressPayload };
    };

export type InRoomState = Extract<RaceClientState, { status: 'inRoom' }>;

export type RaceStoreState = {
  race: RaceClientState;
  /** The latest `server:error`, e.g. a rate limit. Cleared when the room changes. */
  notice: ServerNotice | null;
  /** FR-HOME-4. Connects, creates a room and enters it (seat A). The caller navigates. */
  createRoom: (nickname?: string) => Promise<Result<JoinedRoom>>;
  /**
   * FR-ROOM-1. Connects and joins `code`, reclaiming the seat with a saved seat token if there
   * is one. Does nothing if already joining or in that room.
   */
  joinRoom: (code: string, nickname?: string) => void;
  /** The room page unmounted: disconnect on the next tick unless it remounts (StrictMode). */
  releaseRoom: () => void;
  /** FR-ROOM-7. Gives up the seat immediately and forgets its token. */
  leaveRoom: () => void;
  setReady: (ready: boolean) => void;
  sendProgress: (payload: ProgressPayload) => void;
  requestRematch: () => void;
  dismissNotice: () => void;
};

export type RaceStoreDeps = {
  /** Called once, on first use, so the socket is created lazily (§15.3). */
  getTransport: () => RaceTransport;
  now?: () => number;
};

export type RaceStore = StoreApi<RaceStoreState>;

export function createRaceStore({ getTransport, now = Date.now }: RaceStoreDeps): RaceStore {
  return createStore<RaceStoreState>()((set, get) => {
    let transport: RaceTransport | null = null;
    // Bumped whenever the room session ends or restarts, so late acks for an old one are dropped.
    let generation = 0;
    let teardownTimer: ReturnType<typeof setTimeout> | null = null;

    const connection = (): RaceTransport => {
      if (!transport) {
        transport = getTransport();
        transport.subscribe(handlers);
      }
      return transport;
    };

    const inRoom = (): InRoomState | null => {
      const { race } = get();
      return race.status === 'inRoom' ? race : null;
    };

    /** Online and seated: the only time player actions are sent (FR-DC-6 disables inputs). */
    const onlineInRoom = (): InRoomState | null => {
      const race = inRoom();
      return race?.connection === 'online' ? race : null;
    };

    function enter(joined: JoinedRoom): void {
      saveSeatToken(joined.room.code, joined.seatToken);
      set({
        race: {
          status: 'inRoom',
          code: joined.room.code,
          seatId: joined.seatId,
          room: joined.room,
          connection: 'online',
          clockOffsetMs: joined.room.serverNow - now(),
          ...(joined.room.phase === 'racing' &&
            joined.resumeProgress && {
              resume: {
                startedAt: joined.room.startedAt,
                generation,
                progress: joined.resumeProgress,
              },
            }),
        },
      });
    }

    /** Reclaims the saved seat if possible, otherwise takes a free one (§14.2). */
    async function join(code: string, nickname: string | undefined): Promise<Result<JoinedRoom>> {
      const link = connection();
      await link.connect();
      const seatToken = loadSeatToken(code);
      if (seatToken !== null) {
        const reclaimed = await link.joinRoom({ code, seatToken });
        if (reclaimed.ok || reclaimed.error.code !== 'INVALID_SEAT_TOKEN') return reclaimed;
        // The seat was freed (grace expired, server restarted): join as a new player.
        clearSeatToken(code);
      }
      return link.joinRoom(nickname === undefined ? { code } : { code, nickname });
    }

    function startJoin(code: string, nickname: string | undefined): void {
      const session = ++generation;
      void join(code, nickname).then((result) => {
        if (session !== generation) return;
        if (result.ok) enter(result.data);
        else set({ race: { status: 'joinError', code, error: result.error.code } });
      });
    }

    function cancelTeardown(): void {
      if (teardownTimer !== null) clearTimeout(teardownTimer);
      teardownTimer = null;
    }

    function teardown(): void {
      cancelTeardown();
      generation++;
      // Go idle first, so the socket's own `disconnect` event is ignored.
      set({ race: { status: 'idle' }, notice: null });
      transport?.disconnect();
    }

    const handlers: TransportHandlers = {
      connect: () => {
        const race = inRoom();
        // The first connect is handled by `join`; this is Socket.IO's auto-reconnect (FR-DC-2).
        if (race?.connection !== 'reconnecting') return;
        startJoin(race.code, loadNickname() ?? undefined);
      },
      disconnect: () => {
        const race = inRoom();
        if (race) set({ race: { ...race, connection: 'reconnecting' } });
      },
      roomState: (room) => {
        const race = inRoom();
        if (!race || room.code !== race.code) return;
        set({ race: { ...race, room, clockOffsetMs: room.serverNow - now() } });
      },
      progress: ({ seatId, ...view }) => {
        const race = inRoom();
        if (race?.room.phase !== 'racing') return;
        // Kept for both seats; the race view shows its own seat from the local engine instead.
        const progress = {
          ...race.room.progress,
          [seatId]: { ...race.room.progress[seatId], ...view },
        };
        set({ race: { ...race, room: { ...race.room, progress } } });
      },
      serverError: (notice) => {
        set({ notice });
      },
    };

    return {
      race: { status: 'idle' },
      notice: null,

      createRoom: async (nickname) => {
        cancelTeardown();
        if (get().race.status !== 'idle') teardown();
        const session = ++generation;
        const link = connection();
        await link.connect();
        const result = await link.createRoom(nickname === undefined ? {} : { nickname });
        if (result.ok && session === generation) enter(result.data);
        return result;
      },

      joinRoom: (code, nickname) => {
        cancelTeardown();
        const { race } = get();
        if ((race.status === 'connecting' || race.status === 'inRoom') && race.code === code)
          return;
        if (race.status !== 'idle') teardown();
        set({ race: { status: 'connecting', code }, notice: null });
        startJoin(code, nickname);
      },

      releaseRoom: () => {
        cancelTeardown();
        teardownTimer = setTimeout(teardown, 0);
      },

      leaveRoom: () => {
        const race = inRoom();
        if (race) {
          transport?.leaveRoom();
          clearSeatToken(race.code);
        }
        teardown();
      },

      setReady: (ready) => {
        if (onlineInRoom()) transport?.setReady(ready);
      },

      sendProgress: (payload) => {
        if (onlineInRoom()?.room.phase === 'racing') transport?.sendProgress(payload);
      },

      requestRematch: () => {
        if (onlineInRoom()?.room.phase === 'results') transport?.requestRematch();
      },

      dismissNotice: () => {
        set({ notice: null });
      },
    };
  });
}

/** The app's race store. The socket behind it is created on first use. */
export const raceStore = createRaceStore({
  getTransport: () => createSocketTransport(getSocket()),
});

/** Typed selector hook: `useRaceStore(selectRace)`. Select stable references, not new objects. */
export function useRaceStore<T>(selector: (state: RaceStoreState) => T): T {
  return useStore(raceStore, selector);
}

export const selectRace = (state: RaceStoreState): RaceClientState => state.race;

export const selectPhase = (state: RaceStoreState): RoomPhase | null =>
  state.race.status === 'inRoom' ? state.race.room.phase : null;

export const selectNotice = (state: RaceStoreState): ServerNotice | null => state.notice;
