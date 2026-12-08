import { err, ok, seatTokenStorageKey, type RoomSnapshot } from '@keyclashr/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRaceStore, type RaceStore } from './raceStore';
import {
  CODE,
  createFakeTransport,
  joined,
  lobbyRoom,
  racingRoom,
  resultsRoom,
  SERVER_NOW,
  waitingRoom,
} from './testFixtures';

const LOCAL_NOW = SERVER_NOW - 250; // the server clock runs 250 ms ahead

/** Lets pending promise callbacks (connect → join → set) run. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

let fake: ReturnType<typeof createFakeTransport>;
let store: RaceStore;

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  fake = createFakeTransport();
  store = createRaceStore({ getTransport: () => fake.transport, now: () => LOCAL_NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

async function joinAndEnter(room: RoomSnapshot = waitingRoom()) {
  fake.replyToJoin(ok(joined(room)));
  store.getState().joinRoom(CODE, 'kim');
  await settle();
}

describe('raceStore', () => {
  it('starts idle and does not create the socket until it is used (§15.3)', () => {
    const getTransport = vi.fn(() => fake.transport);
    const lazy = createRaceStore({ getTransport });
    expect(lazy.getState().race).toEqual({ status: 'idle' });
    expect(getTransport).not.toHaveBeenCalled();
  });

  describe('joinRoom', () => {
    it('connects, joins with the nickname and enters the room', async () => {
      fake.replyToJoin(ok(joined(waitingRoom())));
      store.getState().joinRoom(CODE, 'kim');
      expect(store.getState().race).toEqual({ status: 'connecting', code: CODE });

      await settle();
      expect(fake.transport.connect).toHaveBeenCalledOnce();
      expect(fake.transport.joinRoom).toHaveBeenCalledExactlyOnceWith({
        code: CODE,
        nickname: 'kim',
      });
      expect(store.getState().race).toEqual({
        status: 'inRoom',
        code: CODE,
        seatId: 'A',
        room: waitingRoom(),
        connection: 'online',
        clockOffsetMs: 250,
      });
    });

    it('saves the seat token in sessionStorage (FR-ROOM-1)', async () => {
      await joinAndEnter();
      expect(sessionStorage.getItem(seatTokenStorageKey(CODE))).toBe('token-A');
    });

    it('reclaims the seat with a saved token, without a nickname', async () => {
      sessionStorage.setItem(seatTokenStorageKey(CODE), 'saved');
      await joinAndEnter();
      expect(fake.transport.joinRoom).toHaveBeenCalledExactlyOnceWith({
        code: CODE,
        seatToken: 'saved',
      });
    });

    it('drops a stale token and joins as a new player (INVALID_SEAT_TOKEN)', async () => {
      sessionStorage.setItem(seatTokenStorageKey(CODE), 'stale');
      fake.replyToJoin(err('INVALID_SEAT_TOKEN', 'expired'));
      fake.replyToJoin(ok(joined(waitingRoom(), 'B')));
      store.getState().joinRoom(CODE, 'lee');
      await settle();

      expect(fake.transport.joinRoom).toHaveBeenNthCalledWith(2, { code: CODE, nickname: 'lee' });
      expect(store.getState().race).toMatchObject({ status: 'inRoom', seatId: 'B' });
      expect(sessionStorage.getItem(seatTokenStorageKey(CODE))).toBe('token-B');
    });

    it('shows a join error with the server code (FR-ROOM-3)', async () => {
      fake.replyToJoin(err('ROOM_FULL', 'full'));
      store.getState().joinRoom(CODE, 'kim');
      await settle();
      expect(store.getState().race).toEqual({
        status: 'joinError',
        code: CODE,
        error: 'ROOM_FULL',
      });
    });

    it('can retry after a join error', async () => {
      fake.replyToJoin(err('INTERNAL', 'no reply'));
      store.getState().joinRoom(CODE, 'kim');
      await settle();
      await joinAndEnter();
      expect(store.getState().race.status).toBe('inRoom');
    });

    it('does nothing when already joining or in the same room', async () => {
      await joinAndEnter();
      store.getState().joinRoom(CODE, 'kim');
      await settle();
      expect(fake.transport.joinRoom).toHaveBeenCalledOnce();
    });

    it('leaves the previous room before joining another', async () => {
      await joinAndEnter();
      store.getState().joinRoom('ZZZZ22', 'kim');
      expect(fake.transport.disconnect).toHaveBeenCalledOnce();
      expect(store.getState().race).toEqual({ status: 'connecting', code: 'ZZZZ22' });
    });
  });

  describe('releaseRoom (room page unmount)', () => {
    it('disconnects and goes idle on the next tick', async () => {
      vi.useFakeTimers();
      fake.replyToJoin(ok(joined()));
      store.getState().joinRoom(CODE, 'kim');
      await vi.runAllTimersAsync();

      store.getState().releaseRoom();
      expect(fake.transport.disconnect).not.toHaveBeenCalled();
      await vi.runAllTimersAsync();
      expect(fake.transport.disconnect).toHaveBeenCalledOnce();
      expect(store.getState().race).toEqual({ status: 'idle' });
    });

    it('keeps the connection when the page remounts at once (React StrictMode)', async () => {
      vi.useFakeTimers();
      fake.replyToJoin(ok(joined()));
      store.getState().joinRoom(CODE, 'kim');
      store.getState().releaseRoom();
      store.getState().joinRoom(CODE, 'kim');
      await vi.runAllTimersAsync();

      expect(fake.transport.disconnect).not.toHaveBeenCalled();
      expect(fake.transport.joinRoom).toHaveBeenCalledOnce();
      expect(store.getState().race.status).toBe('inRoom');
    });

    it('ignores a join reply that arrives after the page left', async () => {
      vi.useFakeTimers();
      store.getState().joinRoom(CODE, 'kim'); // the reply is never queued yet
      store.getState().releaseRoom();
      await vi.runAllTimersAsync();
      expect(store.getState().race).toEqual({ status: 'idle' });
    });

    it('keeps the seat token so a back-navigation reclaims the seat', async () => {
      await joinAndEnter();
      vi.useFakeTimers();
      store.getState().releaseRoom();
      await vi.runAllTimersAsync();
      expect(sessionStorage.getItem(seatTokenStorageKey(CODE))).toBe('token-A');
    });
  });

  describe('leaveRoom (FR-ROOM-7)', () => {
    it('emits room:leave, forgets the token, disconnects and goes idle', async () => {
      await joinAndEnter();
      store.getState().leaveRoom();
      expect(fake.transport.leaveRoom).toHaveBeenCalledOnce();
      expect(fake.transport.disconnect).toHaveBeenCalledOnce();
      expect(sessionStorage.getItem(seatTokenStorageKey(CODE))).toBeNull();
      expect(store.getState().race).toEqual({ status: 'idle' });
    });
  });

  describe('createRoom (FR-HOME-4)', () => {
    it('creates, enters the room and returns the result for navigation', async () => {
      fake.replyToCreate(ok(joined(waitingRoom())));
      const result = await store.getState().createRoom('kim');
      expect(fake.transport.createRoom).toHaveBeenCalledExactlyOnceWith({ nickname: 'kim' });
      expect(result.ok && result.data.room.code).toBe(CODE);
      expect(store.getState().race).toMatchObject({ status: 'inRoom', code: CODE, seatId: 'A' });
      expect(sessionStorage.getItem(seatTokenStorageKey(CODE))).toBe('token-A');
    });

    it('returns the error and stays idle when creation fails', async () => {
      fake.replyToCreate(err('RATE_LIMITED', 'Too many rooms created. Try again later'));
      const result = await store.getState().createRoom('kim');
      expect(result).toEqual(err('RATE_LIMITED', 'Too many rooms created. Try again later'));
      expect(store.getState().race).toEqual({ status: 'idle' });
    });

    it('lets the room page reuse the seat without joining again', async () => {
      fake.replyToCreate(ok(joined(waitingRoom())));
      await store.getState().createRoom('kim');
      store.getState().joinRoom(CODE, 'kim');
      expect(fake.transport.joinRoom).not.toHaveBeenCalled();
    });
  });

  describe('server events', () => {
    it('room:state replaces the snapshot and updates the clock offset (§8.2)', async () => {
      await joinAndEnter();
      fake.server().roomState({ ...lobbyRoom(), serverNow: LOCAL_NOW + 1000 });
      expect(store.getState().race).toMatchObject({
        room: { phase: 'lobby' },
        clockOffsetMs: 1000,
      });
    });

    it('ignores snapshots for another room', async () => {
      await joinAndEnter();
      fake.server().roomState({ ...lobbyRoom(), code: 'ZZZZ22' });
      expect(store.getState().race).toMatchObject({ room: { phase: 'waiting' } });
    });

    it('race:progress updates the seat and keeps finishStats', async () => {
      await joinAndEnter(
        racingRoom({
          B: { position: 2, wpm: 40, finished: false, finishStats: { accuracy: 1, durationMs: 1 } },
        }),
      );
      fake.server().progress({ seatId: 'B', position: 5, wpm: 55, finished: false });
      const { race } = store.getState();
      if (race.status !== 'inRoom' || race.room.phase !== 'racing') throw new Error('not racing');
      expect(race.room.progress.B).toEqual({
        position: 5,
        wpm: 55,
        finished: false,
        finishStats: { accuracy: 1, durationMs: 1 },
      });
    });

    it('ignores race:progress outside a race', async () => {
      await joinAndEnter(lobbyRoom());
      fake.server().progress({ seatId: 'B', position: 5, wpm: 55, finished: false });
      expect(store.getState().race).toMatchObject({ room: lobbyRoom() });
    });

    it('server:error becomes a dismissible notice', async () => {
      await joinAndEnter();
      fake.server().serverError({ code: 'RATE_LIMITED', message: 'Slow down' });
      expect(store.getState().notice).toEqual({ code: 'RATE_LIMITED', message: 'Slow down' });
      store.getState().dismissNotice();
      expect(store.getState().notice).toBeNull();
    });
  });

  describe('reconnects (FR-DC-2, FR-DC-6)', () => {
    it('marks the room reconnecting while the socket is down', async () => {
      await joinAndEnter();
      fake.server().disconnect();
      expect(store.getState().race).toMatchObject({ status: 'inRoom', connection: 'reconnecting' });
    });

    it('reclaims the seat with the token when the socket comes back', async () => {
      await joinAndEnter(racingRoom());
      fake.server().disconnect();
      fake.replyToJoin(ok(joined(racingRoom())));
      fake.server().connect();
      await settle();

      expect(fake.transport.joinRoom).toHaveBeenLastCalledWith({
        code: CODE,
        seatToken: 'token-A',
      });
      expect(store.getState().race).toMatchObject({ status: 'inRoom', connection: 'online' });
    });

    it('shows a join error if the seat cannot be reclaimed', async () => {
      await joinAndEnter(racingRoom());
      fake.server().disconnect();
      fake.replyToJoin(err('ROOM_NOT_FOUND', 'gone'));
      fake.server().connect();
      await settle();
      expect(store.getState().race).toEqual({
        status: 'joinError',
        code: CODE,
        error: 'ROOM_NOT_FOUND',
      });
    });

    it('ignores the first connect, which join() handles', async () => {
      await joinAndEnter();
      fake.server().connect();
      await settle();
      expect(fake.transport.joinRoom).toHaveBeenCalledOnce();
    });
  });

  describe('player actions', () => {
    it('sends ready, progress and rematch only in the right phase', async () => {
      await joinAndEnter(lobbyRoom());
      store.getState().setReady(true);
      store.getState().sendProgress({ position: 1, totalKeystrokes: 1, errorKeystrokes: 0 });
      store.getState().requestRematch();
      expect(fake.transport.setReady).toHaveBeenCalledExactlyOnceWith(true);
      expect(fake.transport.sendProgress).not.toHaveBeenCalled();
      expect(fake.transport.requestRematch).not.toHaveBeenCalled();

      fake.server().roomState(racingRoom());
      store.getState().sendProgress({ position: 1, totalKeystrokes: 1, errorKeystrokes: 0 });
      expect(fake.transport.sendProgress).toHaveBeenCalledOnce();

      fake.server().roomState(resultsRoom());
      store.getState().requestRematch();
      expect(fake.transport.requestRematch).toHaveBeenCalledOnce();
    });

    it('sends nothing while reconnecting (FR-DC-6)', async () => {
      await joinAndEnter(racingRoom());
      fake.server().disconnect();
      store.getState().sendProgress({ position: 1, totalKeystrokes: 1, errorKeystrokes: 0 });
      store.getState().setReady(true);
      expect(fake.transport.sendProgress).not.toHaveBeenCalled();
      expect(fake.transport.setReady).not.toHaveBeenCalled();
    });
  });
});
