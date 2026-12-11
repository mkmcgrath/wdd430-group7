import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { z } from 'zod';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { io as connectSocket, type Socket } from 'socket.io-client';
import {
  DEFAULT_RACE_TIMINGS,
  MAX_ROOMS,
  SESSION_COOKIE_NAME,
  progressBroadcastSchema,
  roomSnapshotSchema,
  joinedRoomSchema,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type RoomSnapshot,
  type JoinedRoom,
  type PassageDTO,
} from '@keyclashr/shared';
import { createRealtimeServer, sameOrigin, type RealtimeOptions } from './server.js';
import { generateRoomCode, matchesSeatToken } from './RoomManager.js';
import { createPassageSelector } from './passages.js';
import { hashSessionToken } from '../auth/authService.js';
import { createSessionResolver } from '../auth/session.js';
import { createPrisma } from '../db/prisma.js';
import { createRaceService } from '../races/raceService.js';
import { silentLogger } from '../test/helpers.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
const passage: PassageDTO = {
  id: '00000000-0000-4000-8000-000000000001',
  text: 'a'.repeat(100),
  charCount: 100,
  difficulty: 'EASY',
  source: 'Test',
};
const RACE_ID = '00000000-0000-4000-8000-0000000000aa';
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});
async function setup(overrides: Partial<RealtimeOptions> = {}) {
  const http = createServer();
  const realtime = createRealtimeServer(http, {
    logger: silentLogger,
    trustProxy: false,
    resolveSession: () => Promise.resolve(null),
    selectPassage: () => Promise.resolve(passage),
    timings: { ...DEFAULT_RACE_TIMINGS, countdownMs: 100, disconnectGraceMs: 200 },
    ...overrides,
  });
  await new Promise<void>((resolve) => {
    http.listen(0, '127.0.0.1', resolve);
  });
  const address = http.address();
  if (!address || typeof address === 'string') throw new Error('Missing test port');
  const url = `http://127.0.0.1:${address.port}`;
  const clients: Client[] = [];
  cleanups.push(async () => {
    for (const client of clients) client.disconnect();
    await realtime.close();
  });
  const client = (headers: Record<string, string> = {}, transports = ['websocket']) => {
    const socket: Client = connectSocket(url, {
      autoConnect: false,
      reconnection: false,
      forceNew: true,
      extraHeaders: headers,
      transports,
    });
    clients.push(socket);
    return socket;
  };
  const connect = async (headers?: Record<string, string>, transports?: string[]) => {
    const socket = client(headers, transports);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
      socket.connect();
    });
    return socket;
  };
  return { ...realtime, client, connect, url };
}
function data(value: unknown): JoinedRoom {
  const result = z.object({ ok: z.literal(true), data: joinedRoomSchema }).parse(value);
  return result.data;
}

const create = async (client: Client, nickname = 'Alice') =>
  data(await client.timeout(1500).emitWithAck('room:create', { nickname }));
const join = async (client: Client, code: string, nickname = 'Bobby') =>
  data(await client.timeout(1500).emitWithAck('room:join', { code, nickname }));
function state(client: Client, matches: (room: RoomSnapshot) => boolean): Promise<RoomSnapshot> {
  return new Promise((resolve, reject) => {
    const onState = (room: RoomSnapshot) => {
      if (!matches(room)) return;
      clearTimeout(timeout);
      client.off('room:state', onState);
      resolve(room);
    };
    const timeout = setTimeout(() => {
      client.off('room:state', onState);
      reject(new Error('Timed out waiting for room state'));
    }, 2000);
    client.on('room:state', onState);
  });
}
const error = (client: Client) =>
  new Promise<Parameters<ServerToClientEvents['server:error']>[0]>((resolve) => {
    client.once('server:error', resolve);
  });

// Real clients exercise validation, acks, room broadcasts, socket ownership and timers together.
describe('T-A-4 Socket.IO server', () => {
  it.each([['websocket'], ['polling']])(
    'creates and joins over %s on the shared HTTP server',
    async (transport) => {
      const server = await setup();
      const a = await server.connect({}, [transport]);
      const b = await server.connect({}, [transport]);
      const created = await create(a);
      expect(created.seatId).toBe('A');
      expect(created.seatToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
      expect(created.room.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
      const lobby = state(a, (r) => r.phase === 'lobby');
      const joined = await join(b, ` ${created.room.code.toLowerCase()} `);
      expect(joined.seatId).toBe('B');
      expect(joined.seatToken).not.toBe(created.seatToken);
      expect(joined.room).toMatchObject({
        code: created.room.code,
        phase: 'lobby',
        seats: (await lobby).seats,
      });
      expect(roomSnapshotSchema.safeParse(joined.room).success).toBe(true);
      expect(JSON.stringify(joined.room)).not.toMatch(/userId|socketId|seatToken|tokenHash/);
    },
  );
  it('validates payloads, requires guest names, and returns not-found/full errors', async () => {
    const server = await setup();
    const a = await server.connect();
    const b = await server.connect();
    const c = await server.connect();
    expect(await a.emitWithAck('room:create', {})).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PAYLOAD' },
    });
    expect(await a.emitWithAck('room:create', { nickname: '?' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PAYLOAD' },
    });
    expect(await a.emitWithAck('room:join', { code: 'ABC234', nickname: 'Alice' })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_NOT_FOUND' },
    });
    expect(await a.emitWithAck('room:join', { code: 'bad' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PAYLOAD' },
    });
    const created = await create(a);
    await join(b, created.room.code);
    expect(
      await c.emitWithAck('room:join', { code: created.room.code, nickname: 'Carol' }),
    ).toMatchObject({ ok: false, error: { code: 'ROOM_FULL' } });
    const readyError = error(c);
    c.emit('player:ready', { ready: true });
    expect(await readyError).toMatchObject({ code: 'NOT_IN_ROOM' });
  });
  it('uses session identity, ignores supplied nickname, and blocks duplicate registered seats', async () => {
    const resolveSession = vi.fn(() =>
      Promise.resolve({ userId: 'user-1', username: 'Registered' }),
    );
    const server = await setup({ resolveSession });
    const a = await server.connect({ Cookie: 'kc_session=secret' });
    const b = await server.connect();
    const created = await create(a, '?');
    expect(created.room.seats[0]).toMatchObject({ displayName: 'Registered', isGuest: false });
    expect(resolveSession).toHaveBeenCalledWith('kc_session=secret');
    expect(await b.emitWithAck('room:join', { code: created.room.code })).toMatchObject({
      ok: false,
      error: { code: 'ALREADY_IN_ROOM' },
    });
    const reclaimed = data(
      await b.emitWithAck('room:join', { code: created.room.code, seatToken: created.seatToken }),
    );
    expect(reclaimed.seatId).toBe('A');
    const detached = error(a);
    a.emit('player:ready', { ready: true });
    expect(await detached).toMatchObject({ code: 'NOT_IN_ROOM' });
  });
  it('rejects an auth lookup failure without exposing its details', async () => {
    const server = await setup({
      resolveSession: () => Promise.reject(new Error('private DB details')),
    });
    await expect(server.connect()).rejects.toThrow('Unable to authenticate connection');
  });
  it('readies, cancels and restarts countdown, then starts the race from server timestamps', async () => {
    const selectPassage = vi.fn(() => Promise.resolve(passage));
    const server = await setup({ selectPassage });
    const a = await server.connect();
    const b = await server.connect();
    const c = await server.connect();
    const created = await create(a);
    await join(b, created.room.code);
    let countdown = state(a, (r) => r.phase === 'countdown');
    a.emit('player:ready', { ready: true });
    b.emit('player:ready', { ready: true });
    const first = await countdown;
    expect(first).toMatchObject({ phase: 'countdown', passage });
    expect(
      await c.emitWithAck('room:join', { code: created.room.code, nickname: 'Carol' }),
    ).toMatchObject({ ok: false, error: { code: 'RACE_IN_PROGRESS' } });
    const cancelled = state(a, (r) => r.phase === 'lobby');
    b.emit('player:ready', { ready: false });
    expect((await cancelled).seats.every((s) => !s.ready)).toBe(true);
    countdown = state(a, (r) => r.phase === 'countdown');
    const racing = state(a, (r) => r.phase === 'racing');
    a.emit('player:ready', { ready: true });
    b.emit('player:ready', { ready: true });
    const next = await countdown;
    const started = await racing;
    if (next.phase !== 'countdown' || started.phase !== 'racing') throw new Error('Expected race');
    expect(started.startedAt).toBe(next.startsAt);
    expect(started.endsAt - started.startedAt).toBe(DEFAULT_RACE_TIMINGS.raceTimeCapMs);
    expect(selectPassage).toHaveBeenCalledTimes(1);
    expect(roomSnapshotSchema.safeParse(started).success).toBe(true);
  });
  it('leaves immediately, removes broadcast membership, and revokes the seat token', async () => {
    const server = await setup();
    const a = await server.connect();
    const b = await server.connect();
    const created = await create(a);
    const joined = await join(b, created.room.code);
    const waiting = state(a, (r) => r.phase === 'waiting');
    b.emit('room:leave');
    expect((await waiting).seats.map((s) => s.seatId)).toEqual(['A']);
    expect(
      await b.emitWithAck('room:join', { code: created.room.code, seatToken: joined.seatToken }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_SEAT_TOKEN' } });
    const another = await create(b, 'Bobby');
    expect(another.room.code).not.toBe(created.room.code);
    expect(
      await a.emitWithAck('room:join', { code: another.room.code, nickname: 'Alice' }),
    ).toMatchObject({ ok: false, error: { code: 'ALREADY_IN_ROOM' } });
  });
  it('reclaims a disconnected seat and prevents the old connection from controlling it', async () => {
    const server = await setup();
    const a = await server.connect();
    const b = await server.connect();
    const created = await create(a);
    await join(b, created.room.code);
    const disconnected = state(b, (r) => r.seats[0]?.connection === 'disconnected');
    a.disconnect();
    await disconnected;
    const replacement = await server.connect();
    const reconnected = state(b, (r) => r.seats[0]?.connection === 'connected');
    const reclaimed = data(
      await replacement.emitWithAck('room:join', {
        code: created.room.code,
        seatToken: created.seatToken,
      }),
    );
    await reconnected;
    expect(reclaimed.seatId).toBe('A');
    expect(reclaimed.room.seats[0]?.displayName).toBe('Alice');
    expect(reclaimed.seatToken).toBe(created.seatToken);
  });
  it('expires grace and allows a new player to take the freed seat', async () => {
    const server = await setup();
    const a = await server.connect();
    const b = await server.connect();
    const created = await create(a);
    const joined = await join(b, created.room.code);
    const waiting = state(a, (r) => r.phase === 'waiting');
    b.disconnect();
    await waiting;
    const c = await server.connect();
    expect(
      await c.emitWithAck('room:join', { code: created.room.code, seatToken: joined.seatToken }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_SEAT_TOKEN' } });
    expect((await join(c, created.room.code, 'Carol')).seatId).toBe('B');
  });
  it('expires idle rooms and detaches their sockets', async () => {
    const server = await setup({ timings: { ...DEFAULT_RACE_TIMINGS, roomIdleTimeoutMs: 50 } });
    const a = await server.connect();
    const created = await create(a);
    const expired = error(a);
    expect(await expired).toMatchObject({ code: 'ROOM_NOT_FOUND' });
    expect(
      await a.emitWithAck('room:join', { code: created.room.code, seatToken: created.seatToken }),
    ).toMatchObject({ ok: false, error: { code: 'ROOM_NOT_FOUND' } });
    expect((await create(a)).seatId).toBe('A');
  });
  it('does not let a delayed passage lookup overwrite a newer not-ready command', async () => {
    let resolve: (value: PassageDTO) => void = () => {
      throw new Error('Not initialized');
    };
    const selectPassage = vi.fn(
      () =>
        new Promise<PassageDTO>((done) => {
          resolve = done;
        }),
    );
    const server = await setup({ selectPassage });
    const a = await server.connect();
    const b = await server.connect();
    const created = await create(a);
    await join(b, created.room.code);
    a.emit('player:ready', { ready: true });
    await vi.waitFor(() => {
      expect(selectPassage).toHaveBeenCalled();
    });
    a.emit('player:ready', { ready: false });
    // An ack for a later packet ensures the not-ready packet has been handled.
    await a.emitWithAck('room:join', { code: created.room.code });
    const updated = state(a, (r) => r.seats[1]?.ready === true);
    b.emit('player:ready', { ready: true });
    resolve(passage);
    const room = await updated;
    expect(room.phase).toBe('lobby');
    expect(room.seats[0]?.ready).toBe(false);
  });
  it('reports passage failures and retries without leaving the lobby', async () => {
    const selectPassage = vi
      .fn<() => Promise<PassageDTO>>()
      .mockRejectedValueOnce(new Error('private'))
      .mockResolvedValue(passage);
    const server = await setup({ selectPassage });
    const a = await server.connect();
    const b = await server.connect();
    const created = await create(a);
    await join(b, created.room.code);
    const failed = error(a);
    a.emit('player:ready', { ready: true });
    expect(await failed).toEqual({
      code: 'INTERNAL',
      message: 'Unable to start the race. Try again',
    });
    const ready = state(a, (r) => r.seats[0]?.ready === true);
    a.emit('player:ready', { ready: true });
    expect((await ready).phase).toBe('lobby');
    expect(selectPassage).toHaveBeenCalledTimes(2);
  });
  it('limits room creation by IP across sockets', async () => {
    const server = await setup();
    for (let i = 0; i < 10; i++) {
      const socket = await server.connect();
      await create(socket);
    }
    const extra = await server.connect();
    expect(await extra.emitWithAck('room:create', { nickname: 'Alice' })).toMatchObject({
      ok: false,
      error: { code: 'RATE_LIMITED' },
    });
  });
  it('drops socket packets over the per-second limit', async () => {
    const server = await setup();
    const socket = await server.connect();
    for (let i = 0; i < 20; i++)
      await socket.timeout(1500).emitWithAck('room:join', { code: 'ABC234' });
    await expect(
      socket.timeout(100).emitWithAck('room:join', { code: 'ABC234' }),
    ).rejects.toThrow();
  });
  it('rejects malformed wire payloads and missing acknowledgement callbacks', async () => {
    const server = await setup();
    const socket = await server.connect();
    let failure = error(socket);
    // Socket.IO EVENT packet (type 2); bypass the typed client API deliberately.
    socket.io.engine.write('2["player:ready",{"ready":"yes"}]');
    expect(await failure).toMatchObject({ code: 'INVALID_PAYLOAD' });
    failure = error(socket);
    socket.io.engine.write('2["room:create",{"nickname":"Alice"}]');
    expect(await failure).toMatchObject({ code: 'INVALID_PAYLOAD' });
    expect((await create(socket)).seatId).toBe('A');
  });
  it('rejects new rooms at capacity without evicting existing rooms', async () => {
    const server = await setup();
    const client = await server.connect();
    const socket = server.io.sockets.sockets.get(client.id ?? '');
    if (!socket) throw new Error('Missing server socket');
    for (let i = 0; i < MAX_ROOMS; i++) {
      expect(server.manager.create(socket, 'Alice').ok).toBe(true);
      server.manager.leave(socket);
    }
    expect(server.manager.create(socket, 'Alice')).toMatchObject({
      ok: false,
      error: { code: 'SERVER_BUSY' },
    });
  });
  it('does not let an old socket leave or disconnect its reclaimed seat', async () => {
    const server = await setup();
    const a = await server.connect();
    const b = await server.connect();
    const created = await create(a);
    await join(b, created.room.code);
    const replacement = await server.connect();
    data(
      await replacement.emitWithAck('room:join', {
        code: created.room.code,
        seatToken: created.seatToken,
      }),
    );
    a.emit('room:leave');
    a.disconnect();
    const ready = state(b, (r) => r.seats[0]?.ready === true);
    replacement.emit('player:ready', { ready: true });
    const room = await ready;
    expect(room.seats[0]).toMatchObject({
      connection: 'connected',
      ready: true,
      graceEndsAt: null,
    });
    expect(room.phase).toBe('lobby');
  });
  it('does not apply pending readiness after a seat leaves and is reused', async () => {
    let resolve: (value: PassageDTO) => void = () => {
      throw new Error('Not initialized');
    };
    const selectPassage = vi.fn(
      () =>
        new Promise<PassageDTO>((done) => {
          resolve = done;
        }),
    );
    const server = await setup({ selectPassage });
    const a = await server.connect();
    const b = await server.connect();
    const created = await create(a);
    await join(b, created.room.code);
    b.emit('player:ready', { ready: true });
    await vi.waitFor(() => {
      expect(selectPassage).toHaveBeenCalled();
    });
    const waiting = state(a, (r) => r.phase === 'waiting');
    b.emit('room:leave');
    await waiting;
    const c = await server.connect();
    await join(c, created.room.code, 'Carol');
    const ready = state(a, (r) => r.seats[0]?.ready === true);
    a.emit('player:ready', { ready: true });
    resolve(passage);
    const room = await ready;
    expect(room.phase).toBe('lobby');
    expect(room.seats[1]).toMatchObject({ displayName: 'Carol', ready: false });
  });
  it('uses one timestamp when a join crosses the idle deadline', async () => {
    let time = 0;
    const now = vi.fn(() => time);
    const server = await setup({
      now,
      timings: { ...DEFAULT_RACE_TIMINGS, roomIdleTimeoutMs: 1000 },
    });
    const a = await server.connect();
    const b = await server.connect();
    const owner = server.io.sockets.sockets.get(a.id ?? '');
    const guest = server.io.sockets.sockets.get(b.id ?? '');
    if (!owner || !guest) throw new Error('Missing sockets');
    const created = data(server.manager.create(owner, 'Alice'));
    time = 1000;
    now.mockReturnValueOnce(999);
    const joined = data(server.manager.join(guest, { code: created.room.code }, 'Bobby'));
    expect(joined.room.phase).toBe('lobby');
    expect(joined.room.serverNow).toBe(999);
    expect(guest.data.seatId).toBe('B');
  });
  it('keeps a reclaimed seat when time advances during the command', async () => {
    let time = 0;
    const now = vi.fn(() => time);
    const server = await setup({
      now,
      timings: { ...DEFAULT_RACE_TIMINGS, disconnectGraceMs: 1000 },
    });
    const a = await server.connect();
    const b = await server.connect();
    const owner = server.io.sockets.sockets.get(a.id ?? '');
    const replacement = server.io.sockets.sockets.get(b.id ?? '');
    if (!owner || !replacement) throw new Error('Missing sockets');
    const created = data(server.manager.create(owner, 'Alice'));
    server.manager.disconnect(owner);
    time = 1000;
    now.mockReturnValueOnce(999);
    const joined = data(
      server.manager.join(
        replacement,
        { code: created.room.code, seatToken: created.seatToken },
        null,
      ),
    );
    expect(joined.room.seats[0]).toMatchObject({ seatId: 'A', connection: 'connected' });
    expect(replacement.data.seatId).toBe('A');
  });
  it('re-arms an early expiration callback until the wall-clock deadline', async () => {
    let time = 0;
    const server = await setup({
      now: () => time,
      timings: { ...DEFAULT_RACE_TIMINGS, roomIdleTimeoutMs: 100 },
    });
    const client = await server.connect();
    const socket = server.io.sockets.sockets.get(client.id ?? '');
    if (!socket) throw new Error('Missing socket');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      server.manager.create(socket, 'Alice');
      time = 99;
      vi.advanceTimersByTime(100);
      expect(socket.data.roomCode).not.toBeNull();
      time = 100;
      vi.advanceTimersByTime(1);
      expect(socket.data.roomCode).toBeNull();
    } finally {
      server.manager.close();
      vi.useRealTimers();
    }
  });
  it('validates and relays progress, samples on timers, and completes both players', async () => {
    let time = 0;
    const completed = vi
      .fn<NonNullable<RealtimeOptions['onCompleted']>>()
      .mockResolvedValue(RACE_ID);
    const server = await setup({
      now: () => time,
      onCompleted: completed,
      resolveSession: (cookie) =>
        Promise.resolve(cookie ? { userId: 'registered', username: 'Alice' } : null),
      timings: { ...DEFAULT_RACE_TIMINGS, countdownMs: 100, raceTimeCapMs: 10000 },
    });
    const a = await server.connect({ Cookie: 'registered' });
    const b = await server.connect();
    const owner = server.io.sockets.sockets.get(a.id ?? '');
    const opponent = server.io.sockets.sockets.get(b.id ?? '');
    if (!owner || !opponent) throw new Error('Missing sockets');
    const states: RoomSnapshot[] = [];
    const updates: unknown[] = [];
    owner.onAnyOutgoing((event: string, payload: unknown) => {
      if (event === 'room:state') states.push(roomSnapshotSchema.parse(payload));
      if (event === 'race:progress') updates.push(payload);
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const created = data(server.manager.create(owner, 'Alice'));
      server.manager.join(opponent, { code: created.room.code }, 'Bobby');
      await server.manager.ready(owner, true);
      await server.manager.ready(opponent, true);
      time = 100;
      vi.advanceTimersByTime(100);
      server.manager.progress(owner, { position: 100, totalKeystrokes: 100, errorKeystrokes: 0 });
      expect(updates).toHaveLength(0); // Implausible at race start.
      time = 1100;
      vi.advanceTimersByTime(1000);
      server.manager.progress(owner, { position: 20, totalKeystrokes: 25, errorKeystrokes: 5 });
      expect(updates.at(-1)).toEqual({ seatId: 'A', position: 20, wpm: 240, finished: false });
      const count = updates.length;
      server.manager.progress(owner, { position: 10, totalKeystrokes: 24, errorKeystrokes: 5 });
      expect(updates).toHaveLength(count);
      time = 2100;
      vi.advanceTimersByTime(1000);
      time = 5100;
      vi.advanceTimersByTime(3000);
      const beforeFinish = updates.length;
      server.manager.progress(owner, { position: 100, totalKeystrokes: 100, errorKeystrokes: 5 });
      expect(updates).toHaveLength(beforeFinish);
      server.manager.progress(owner, { position: 100, totalKeystrokes: 110, errorKeystrokes: 5 });
      const firstFinish = states.at(-1);
      if (firstFinish?.phase !== 'racing')
        throw new Error('Expected the opponent to still be racing');
      expect(firstFinish.progress.A).toMatchObject({
        finished: true,
        wpm: 240,
        finishStats: { durationMs: 5000, accuracy: 105 / 110 },
      });
      expect(firstFinish.progress.B?.finishStats).toBeUndefined();
      expect(completed).not.toHaveBeenCalled();
      server.manager.progress(owner, { position: 0, totalKeystrokes: 110, errorKeystrokes: 5 });
      expect(updates.at(-1)).toMatchObject({ position: 100, finished: true });
      server.manager.progress(opponent, {
        position: 100,
        totalKeystrokes: 100,
        errorKeystrokes: 0,
      });
      const results = states.at(-1);
      if (results?.phase !== 'results') throw new Error('Expected results');
      expect(results.results.participants.map((p) => p.result)).toEqual(['DRAW', 'DRAW']);
      expect(results.results.participants[0]).toMatchObject({
        durationMs: 5000,
        accuracy: 105 / 110,
        wpm: 240,
      });
      expect(results.results.participants[0]?.wpmSamples).toContainEqual({ t: 2, wpm: 120 });
      expect(results.results.participants[0]?.wpmSamples.at(-1)).toEqual({ t: 5, wpm: 240 });
      expect(completed).toHaveBeenCalledTimes(1);
      time = 20100;
      vi.advanceTimersByTime(15000);
      expect(completed).toHaveBeenCalledTimes(1);
    } finally {
      server.manager.close();
      vi.useRealTimers();
    }
  });
  it('parses progress on the wire and relays authoritative values to the opponent', async () => {
    let time = 0;
    const server = await setup({ now: () => time });
    const a = await server.connect();
    const b = await server.connect();
    const created = await create(a);
    await join(b, created.room.code);
    const countdown = state(a, (room) => room.phase === 'countdown');
    a.emit('player:ready', { ready: true });
    b.emit('player:ready', { ready: true });
    await countdown;
    const invalid = error(a);
    a.io.engine.write('2["race:progress",{"position":1,"totalKeystrokes":0,"errorKeystrokes":1}]');
    expect(await invalid).toMatchObject({ code: 'INVALID_PAYLOAD' });
    time = 5100;
    const relayed = new Promise<unknown>((resolve) => {
      b.once('race:progress', resolve);
    });
    a.io.engine.write(
      '2["race:progress",{"position":50,"totalKeystrokes":55,"errorKeystrokes":5,"wpm":9999,"seatId":"B"}]',
    );
    expect(await relayed).toEqual({ seatId: 'A', position: 50, wpm: 120, finished: false });
  });
  describe('T-A-6 race lifecycle', () => {
    async function startRace(options: Partial<RealtimeOptions> = {}) {
      let now = 0;
      const server = await setup({ now: () => now, ...options });
      const a = await server.connect({ Cookie: 'registered' });
      const b = await server.connect();
      const created = await create(a);
      const opponent = await join(b, created.room.code);
      const countdown = state(a, (room) => room.phase === 'countdown');
      a.emit('player:ready', { ready: true });
      b.emit('player:ready', { ready: true });
      const pending = await countdown;
      if (pending.phase !== 'countdown') throw new Error('Expected countdown');
      now = pending.startsAt + 5000;
      const racing = state(a, (room) => room.phase === 'racing');
      const payload = { position: 40, totalKeystrokes: 50, errorKeystrokes: 5 };
      a.emit('race:progress', payload);
      await racing;
      // An ack for a later packet ensures the server has handled the progress update.
      await a
        .timeout(1500)
        .emitWithAck('room:join', { code: created.room.code, seatToken: created.seatToken });
      const finish = async () => {
        const results = state(a, (room) => room.phase === 'results');
        a.emit('race:progress', { position: 100, totalKeystrokes: 110, errorKeystrokes: 5 });
        b.emit('race:progress', { position: 100, totalKeystrokes: 100, errorKeystrokes: 0 });
        return results;
      };
      return {
        ...server,
        a,
        b,
        created,
        opponent,
        payload,
        finish,
        advance: (ms: number) => {
          now += ms;
        },
      };
    }

    it('reclaims a racing seat with its accepted position and private counters', async () => {
      const { a, b, connect, created, payload } = await startRace();
      const disconnected = state(b, (room) => room.seats[0]?.connection === 'disconnected');
      a.disconnect();
      const grace = await disconnected;
      expect(grace.seats[0]?.graceEndsAt).toBe(grace.serverNow + 200);
      expect(grace).not.toHaveProperty('resumeProgress');
      const replacement = await connect();
      const joined = data(
        await replacement.timeout(1500).emitWithAck('room:join', {
          code: created.room.code,
          seatToken: created.seatToken,
        }),
      );
      expect(joined).toMatchObject({
        seatId: 'A',
        resumeProgress: payload,
        room: { phase: 'racing', progress: { A: { position: 40 } } },
      });
      const relayed = new Promise<unknown>((resolve) => {
        b.once('race:progress', resolve);
      });
      replacement.emit('race:progress', { position: 41, totalKeystrokes: 51, errorKeystrokes: 5 });
      expect(await relayed).toMatchObject({ seatId: 'A', position: 41 });
    });

    it('forfeits an expired seat while the opponent can finish', async () => {
      const { a, b, connect, created, advance } = await startRace();
      const disconnected = state(b, (room) => room.seats[0]?.connection === 'disconnected');
      a.disconnect();
      await disconnected;
      advance(200);
      const replacement = await connect();
      const token: unknown = await replacement.timeout(1500).emitWithAck('room:join', {
        code: created.room.code,
        seatToken: created.seatToken,
      });
      expect(token).toMatchObject({ ok: false, error: { code: 'INVALID_SEAT_TOKEN' } });
      const results = state(b, (room) => room.phase === 'results');
      b.emit('race:progress', { position: 100, totalKeystrokes: 100, errorKeystrokes: 0 });
      expect(await results).toMatchObject({
        results: {
          participants: [
            { seatId: 'A', status: 'FORFEIT', result: 'LOSS', durationMs: 5200 },
            { seatId: 'B', status: 'FINISHED', result: 'WIN' },
          ],
        },
      });
      const reopened = data(
        await replacement.timeout(1500).emitWithAck('room:join', {
          code: created.room.code,
          nickname: 'Carol',
        }),
      );
      expect(reopened).toMatchObject({
        seatId: 'A',
        room: {
          code: created.room.code,
          phase: 'lobby',
        },
      });
      expect(reopened.room.seats).toHaveLength(2);
      expect(reopened.room.seats.find((seat) => seat.seatId === 'A')).toMatchObject({
        displayName: 'Carol',
        ready: false,
      });
      expect(reopened.room.seats.find((seat) => seat.seatId === 'B')?.ready).toBe(false);
    });

    it.each(['neither', 'A', 'B'])(
      'closes an abandoned registered duel without saving when %s previously finished',
      async (finishedSeat) => {
        const completed = vi.fn<NonNullable<RealtimeOptions['onCompleted']>>();
        const { a, b, connect, created, advance, io } = await startRace({
          onCompleted: completed,
          resolveSession: (cookie) =>
            Promise.resolve(cookie ? { userId: 'user-1', username: 'Alice' } : null),
        });
        if (finishedSeat !== 'neither') {
          const finished = state(
            b,
            (room) =>
              room.phase === 'racing' &&
              (finishedSeat === 'A'
                ? room.progress.A?.finished === true
                : room.progress.B?.finished === true),
          );
          const finisher = finishedSeat === 'A' ? a : b;
          finisher.emit('race:progress', {
            position: 100,
            totalKeystrokes: 110,
            errorKeystrokes: 5,
          });
          await finished;
        }
        const disconnected = state(b, (room) => room.seats[0]?.connection === 'disconnected');
        a.disconnect();
        await disconnected;
        const second = io.sockets.sockets.get(b.id ?? '');
        if (!second) throw new Error('Expected the second socket');
        const bothDisconnected = new Promise<void>((resolve) => {
          second.once('disconnect', () => {
            resolve();
          });
        });
        b.disconnect();
        await bothDisconnected;
        const replacement = await connect();
        const early: unknown = await replacement
          .timeout(1500)
          .emitWithAck('room:join', { code: created.room.code, nickname: 'Carol' });
        expect(early).toMatchObject({ ok: false, error: { code: 'RACE_IN_PROGRESS' } });
        advance(200);
        expect(
          await replacement
            .timeout(1500)
            .emitWithAck('room:join', { code: created.room.code, seatToken: created.seatToken }),
        ).toMatchObject({ ok: false, error: { code: 'ROOM_NOT_FOUND' } });
        expect(completed).not.toHaveBeenCalled();
      },
    );

    it('starts a rematch only after both players request one and excludes the last passage', async () => {
      const nextPassage = {
        ...passage,
        id: '00000000-0000-4000-8000-000000000002',
        text: 'b'.repeat(100),
      };
      const selectPassage = vi
        .fn<RealtimeOptions['selectPassage']>()
        .mockResolvedValueOnce(passage)
        .mockResolvedValueOnce(nextPassage);
      const { a, b, finish, advance } = await startRace({ selectPassage });
      await finish();
      const requested = state(
        b,
        (room) => room.phase === 'results' && room.rematchRequestedBy.includes('A'),
      );
      a.emit('race:rematch');
      expect(await requested).toMatchObject({ rematchRequestedBy: ['A'] });
      expect(selectPassage).toHaveBeenCalledTimes(1);
      const countdown = state(a, (room) => room.phase === 'countdown');
      a.emit('race:rematch');
      b.emit('race:rematch');
      const next = await countdown;
      expect(next).toMatchObject({ passage: nextPassage });
      expect(selectPassage).toHaveBeenLastCalledWith(passage.id);
      expect(selectPassage).toHaveBeenCalledTimes(2);
      advance(100);
      const racing = state(a, (room) => room.phase === 'racing');
      a.emit('race:progress', { position: 0, totalKeystrokes: 0, errorKeystrokes: 0 });
      expect(await racing).toMatchObject({ progress: { A: { position: 0 }, B: { position: 0 } } });
    });

    it('discards a pending rematch if the opponent leaves results', async () => {
      let resolvePassage: (passage: PassageDTO) => void = () => {
        throw new Error('Passage lookup was never initialized');
      };
      const pending = new Promise<PassageDTO>((resolve) => {
        resolvePassage = resolve;
      });
      const selectPassage = vi
        .fn<RealtimeOptions['selectPassage']>()
        .mockResolvedValueOnce(passage)
        .mockReturnValueOnce(pending);
      const { a, b, created, finish } = await startRace({ selectPassage });
      await finish();
      const requested = state(
        a,
        (room) => room.phase === 'results' && room.rematchRequestedBy.includes('B'),
      );
      b.emit('race:rematch');
      await requested;
      a.emit('race:rematch');
      await vi.waitFor(() => {
        expect(selectPassage).toHaveBeenCalledTimes(2);
      });
      const waiting = state(a, (room) => room.phase === 'waiting');
      b.emit('room:leave');
      await waiting;
      resolvePassage({ ...passage, id: '00000000-0000-4000-8000-000000000002' });
      const joined = data(
        await a
          .timeout(1500)
          .emitWithAck('room:join', { code: created.room.code, seatToken: created.seatToken }),
      );
      expect(joined.room).toMatchObject({ phase: 'waiting', seats: [{ seatId: 'A' }] });
    });
  });
  it('rejects cross-origin browser handshakes', async () => {
    const server = await setup();
    await expect(server.connect({ Origin: 'https://elsewhere.example' })).rejects.toThrow();
  });
  it('closes active sockets and timers idempotently', async () => {
    const server = await setup();
    const a = await server.connect();
    await create(a);
    const disconnected = new Promise<void>((resolve) => {
      a.once('disconnect', () => {
        resolve();
      });
    });
    await server.close();
    await disconnected;
    await server.close();
    expect(server.io.sockets.sockets.size).toBe(0);
  });
});

// T-B-6: the save runs after results are shown; its raceId arrives in a second broadcast.
describe('T-B-6 duel persistence hook', () => {
  async function raceToResults(onCompleted: NonNullable<RealtimeOptions['onCompleted']>) {
    let time = 0;
    const server = await setup({
      now: () => time,
      onCompleted,
      resolveSession: (cookie) =>
        Promise.resolve(cookie ? { userId: 'registered', username: 'Alice' } : null),
    });
    const a = await server.connect({ Cookie: 'registered' });
    const b = await server.connect();
    const created = await create(a);
    await join(b, created.room.code);
    // Everything each player receives from here on, in order.
    const seen: { a: RoomSnapshot[]; b: RoomSnapshot[] } = { a: [], b: [] };
    a.on('room:state', (room) => seen.a.push(room));
    b.on('room:state', (room) => seen.b.push(room));
    const countdown = state(b, (room) => room.phase === 'countdown');
    a.emit('player:ready', { ready: true });
    b.emit('player:ready', { ready: true });
    await countdown;
    time = 30_100;
    const shown = state(b, (room) => room.phase === 'results');
    const done = { position: 100, totalKeystrokes: 100, errorKeystrokes: 0 };
    a.emit('race:progress', done);
    b.emit('race:progress', done);
    const results = await shown;
    if (results.phase !== 'results') throw new Error('Expected results');
    return { a, b, results, seen };
  }
  const flush = () =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, 50);
    });

  it('shows results at once, then re-broadcasts them with the saved raceId', async () => {
    const saved = vi.fn<NonNullable<RealtimeOptions['onCompleted']>>().mockResolvedValue(RACE_ID);
    const { results, seen } = await raceToResults(saved);
    await flush();
    // The first results broadcast doesn't wait for the database.
    expect(results.results.raceId).toBeNull();
    for (const states of [seen.a, seen.b]) {
      const shown = states.flatMap((room) => (room.phase === 'results' ? [room.results] : []));
      expect(shown.map((r) => r.raceId)).toEqual([null, RACE_ID]);
      expect(shown.at(-1)?.participants).toEqual(results.results.participants);
    }
    expect(saved).toHaveBeenCalledTimes(1);
    expect(saved.mock.calls[0]?.[0].participants.map((p) => p.seat.userId)).toEqual([
      'registered',
      null,
    ]);
  });

  it('keeps raceId null and logs when the save fails (NFR-REL-3)', async () => {
    const logged = vi.spyOn(silentLogger, 'error');
    try {
      const failing = vi
        .fn<NonNullable<RealtimeOptions['onCompleted']>>()
        .mockRejectedValue(new Error('db down'));
      const { results, seen } = await raceToResults(failing);
      await flush();
      expect(results.results.raceId).toBeNull();
      const withId = [...seen.a, ...seen.b].filter(
        (room) => room.phase === 'results' && room.results.raceId !== null,
      );
      expect(withId).toEqual([]);
      expect(logged).toHaveBeenCalledWith(
        expect.objectContaining({ err: 'db down' }),
        'race persistence failed',
      );
    } finally {
      logged.mockRestore();
    }
  });

  it('does not attach a raceId once the room has moved on from those results', async () => {
    let resolveSave: (raceId: string) => void = () => undefined;
    const pending = vi.fn<NonNullable<RealtimeOptions['onCompleted']>>(
      () =>
        new Promise<string>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const { a, b } = await raceToResults(pending);
    const left = state(b, (room) => room.phase !== 'results');
    a.emit('room:leave');
    await left;
    const later: RoomSnapshot[] = [];
    b.on('room:state', (room) => later.push(room));
    resolveSave(RACE_ID);
    await flush();
    expect(pending).toHaveBeenCalledTimes(1);
    expect(later).toEqual([]);
  });
});

describe('T-A-8 realtime integration', () => {
  it('broadcasts grace expiry during a race without another client command', async () => {
    const disconnectGraceMs = 100;
    const { connect } = await setup({
      timings: { ...DEFAULT_RACE_TIMINGS, countdownMs: 50, disconnectGraceMs },
    });
    const a = await connect();
    const b = await connect();
    const created = await create(a);
    await join(b, created.room.code);
    const started = state(b, (room) => room.phase === 'racing');
    a.emit('player:ready', { ready: true });
    b.emit('player:ready', { ready: true });
    await started;

    const disconnected = state(
      b,
      (room) =>
        room.phase === 'racing' &&
        room.seats.some((seat) => seat.seatId === 'A' && seat.connection === 'disconnected'),
    );
    const forfeited = state(
      b,
      (room) => room.phase === 'racing' && room.seats.every((seat) => seat.seatId !== 'A'),
    );
    const updates = Promise.all([disconnected, forfeited]);
    a.disconnect();
    const [offline, expired] = await updates;
    expect(offline.seats.find((seat) => seat.seatId === 'A')?.graceEndsAt).toBe(
      offline.serverNow + disconnectGraceMs,
    );
    expect(expired.seats.map((seat) => seat.seatId)).toEqual(['B']);
  });

  it('broadcasts time cap results to both clients without a progress packet', async () => {
    const raceTimeCapMs = 150;
    const { connect } = await setup({
      timings: { ...DEFAULT_RACE_TIMINGS, countdownMs: 50, raceTimeCapMs },
    });
    const a = await connect();
    const b = await connect();
    const created = await create(a);
    await join(b, created.room.code);
    const results = Promise.all([
      state(a, (room) => room.phase === 'results'),
      state(b, (room) => room.phase === 'results'),
    ]);
    a.emit('player:ready', { ready: true });
    b.emit('player:ready', { ready: true });
    const [resultA, resultB] = await results;
    expect(resultA).toMatchObject({
      results: {
        raceId: null,
        participants: [
          { seatId: 'A', status: 'DNF', result: 'DRAW', durationMs: raceTimeCapMs },
          { seatId: 'B', status: 'DNF', result: 'DRAW', durationMs: raceTimeCapMs },
        ],
      },
    });
    if (resultA.phase !== 'results') throw new Error('Expected race results');
    expect(resultB).toMatchObject({ phase: 'results', results: resultA.results });
  });

  it.skipIf(!process.env.DATABASE_URL)(
    'authenticates a registered racer, relays progress, and saves the duel in Postgres',
    async () => {
      const prisma = createPrisma(process.env.DATABASE_URL ?? '');
      const username = `socket_${randomBytes(5).toString('hex')}`;
      const writes: Promise<string>[] = [];
      let close: (() => Promise<void>) | undefined;
      try {
        const token = randomBytes(32).toString('base64url');
        const user = await prisma.user.create({
          data: {
            username,
            usernameNormalized: username,
            email: `${username}@example.test`,
            passwordHash: 'unused',
            sessions: {
              create: {
                tokenHash: hashSessionToken(token),
                expiresAt: new Date(Date.now() + 60_000),
              },
            },
          },
        });
        let now = Date.now();
        const service = createRaceService(prisma);
        const server = await setup({
          now: () => now,
          resolveSession: createSessionResolver(prisma),
          selectPassage: createPassageSelector(prisma),
          onCompleted: (duel) => {
            const pending = service.saveDuel(duel);
            writes.push(pending);
            return pending;
          },
        });
        close = server.close;
        const a = await server.connect({ Cookie: `${SESSION_COOKIE_NAME}=${token}` });
        const b = await server.connect();
        const created = data(await a.timeout(1500).emitWithAck('room:create', {}));
        expect(created.room.seats[0]).toMatchObject({ displayName: username, isGuest: false });
        await join(b, created.room.code);
        const counting = state(b, (room) => room.phase === 'countdown');
        a.emit('player:ready', { ready: true });
        b.emit('player:ready', { ready: true });
        const countdown = await counting;
        if (countdown.phase !== 'countdown') throw new Error('Expected countdown');
        const { startsAt, passage: selected } = countdown;

        // Advance server time to allow plausible progress for any seeded passage.
        now = startsAt + 20_000;
        const racing = state(b, (room) => room.phase === 'racing');
        const relay = new Promise<unknown>((resolve, reject) => {
          const onProgress = (payload: unknown) => {
            clearTimeout(timeout);
            resolve(payload);
          };
          const timeout = setTimeout(() => {
            b.off('race:progress', onProgress);
            reject(new Error('Timed out waiting for race progress'));
          }, 2000);
          b.once('race:progress', onProgress);
        });
        const liveUpdates = Promise.all([racing, relay]);
        a.emit('race:progress', { position: 25, totalKeystrokes: 28, errorKeystrokes: 3 });
        const [startedRoom, relayedProgress] = await liveUpdates;
        expect(startedRoom).toMatchObject({ startedAt: startsAt });
        expect(progressBroadcastSchema.parse(relayedProgress)).toEqual({
          seatId: 'A',
          position: 25,
          wpm: 15,
          finished: false,
        });

        const saved = (room: RoomSnapshot) =>
          room.phase === 'results' && room.results.raceId !== null;
        const firstFinish = state(
          b,
          (room) => room.phase === 'racing' && room.progress.A?.finished === true,
        );
        const { charCount } = selected;
        now = startsAt + 30_000;
        a.emit('race:progress', {
          position: charCount,
          totalKeystrokes: charCount + 3,
          errorKeystrokes: 3,
        });
        await firstFinish;
        const savedResults = Promise.all([state(a, saved), state(b, saved)]);
        now = startsAt + 40_000;
        b.emit('race:progress', {
          position: charCount,
          totalKeystrokes: charCount,
          errorKeystrokes: 0,
        });
        const [resultA, resultB] = await savedResults;
        if (resultA.phase !== 'results' || !resultA.results.raceId)
          throw new Error('Expected saved race');
        expect(resultB).toMatchObject({ phase: 'results', results: resultA.results });
        const row = await prisma.race.findUniqueOrThrow({
          where: { id: resultA.results.raceId },
          include: { participants: { orderBy: { place: 'asc' } } },
        });
        expect(row).toMatchObject({
          mode: 'DUEL',
          passageId: selected.id,
          startedAt: new Date(startsAt),
          endedAt: new Date(startsAt + 40_000),
          participants: [
            {
              userId: user.id,
              place: 1,
              status: 'FINISHED',
              result: 'WIN',
              totalKeystrokes: charCount + 3,
              errorKeystrokes: 3,
            },
            {
              userId: null,
              place: 2,
              status: 'FINISHED',
              result: 'LOSS',
              totalKeystrokes: charCount,
              errorKeystrokes: 0,
            },
          ],
        });
      } finally {
        try {
          // Stop new writes and drain any already started before deleting fixtures.
          await close?.();
          await Promise.allSettled(writes);
          await prisma.race.deleteMany({
            where: { participants: { some: { user: { username } } } },
          });
          await prisma.user.deleteMany({ where: { username } });
        } finally {
          await prisma.$disconnect();
        }
      }
    },
  );
});

describe('room secrets and origin policy', () => {
  it('generates valid codes and compares seat tokens', () => {
    const codes = Array.from({ length: 100 }, generateRoomCode);
    expect(codes.every((code) => /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(code))).toBe(true);
    expect(matchesSeatToken('token', 'token')).toBe(true);
    expect(matchesSeatToken('taken', 'token')).toBe(false);
    expect(matchesSeatToken('short', 'longer')).toBe(false);
  });
  it('allows same-origin and non-browser connections but rejects malformed origins', () => {
    expect(sameOrigin({ headers: { host: 'example.test', origin: 'https://example.test' } })).toBe(
      true,
    );
    expect(
      sameOrigin({ headers: { host: 'localhost:5173', origin: 'http://localhost:5173' } }),
    ).toBe(true);
    expect(sameOrigin({ headers: {} })).toBe(true);
    expect(sameOrigin({ headers: { host: 'example.test', origin: 'null' } })).toBe(false);
    expect(sameOrigin({ headers: { host: 'example.test', origin: 'ftp://example.test' } })).toBe(
      false,
    );
  });
});
