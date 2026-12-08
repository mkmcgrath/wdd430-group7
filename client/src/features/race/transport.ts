import {
  err,
  errorCodeSchema,
  joinedRoomSchema,
  progressBroadcastSchema,
  roomSnapshotSchema,
  type JoinedRoom,
  type ProgressBroadcast,
  type ProgressPayload,
  type Result,
  type RoomCreatePayload,
  type RoomJoinPayload,
  type RoomSnapshot,
} from '@keyclashr/shared';
import { z } from 'zod';
import type { RaceSocket } from '../../lib/socket';

/** How long to wait for a `room:create`/`room:join` ack once connected. */
export const ACK_TIMEOUT_MS = 10_000;

const serverNoticeSchema = z.object({ code: errorCodeSchema, message: z.string() });

/** A `server:error` event: shown to the player, never fatal. */
export type ServerNotice = z.infer<typeof serverNoticeSchema>;

const joinResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: joinedRoomSchema }),
  z.object({ ok: z.literal(false), error: serverNoticeSchema }),
]);

const NO_REPLY = "The server didn't respond. Check your connection and try again.";

/**
 * Validates a create/join ack. Server data is external input (§16.2), so a malformed reply
 * becomes an error result instead of reaching the store.
 */
export function parseJoinResult(raw: unknown): Result<JoinedRoom> {
  const parsed = joinResultSchema.safeParse(raw);
  return parsed.success ? parsed.data : err('INTERNAL', 'Unexpected reply from the server');
}

export const parseRoomSnapshot = (raw: unknown): RoomSnapshot | null =>
  roomSnapshotSchema.safeParse(raw).data ?? null;

export const parseProgressBroadcast = (raw: unknown): ProgressBroadcast | null =>
  progressBroadcastSchema.safeParse(raw).data ?? null;

export const parseServerNotice = (raw: unknown): ServerNotice | null =>
  serverNoticeSchema.safeParse(raw).data ?? null;

/** What the race store hears from the server. Every payload is already validated. */
export type TransportHandlers = {
  connect: () => void;
  disconnect: () => void;
  roomState: (room: RoomSnapshot) => void;
  progress: (progress: ProgressBroadcast) => void;
  serverError: (notice: ServerNotice) => void;
};

/**
 * The race store's view of the socket (§15.3). Keeping it this small lets the store be tested
 * with a plain fake, and keeps components away from the socket entirely.
 */
export type RaceTransport = {
  /** Connects if needed. Resolves once connected; waits through a server cold start. */
  connect: () => Promise<void>;
  disconnect: () => void;
  createRoom: (payload: RoomCreatePayload) => Promise<Result<JoinedRoom>>;
  joinRoom: (payload: RoomJoinPayload) => Promise<Result<JoinedRoom>>;
  leaveRoom: () => void;
  setReady: (ready: boolean) => void;
  sendProgress: (payload: ProgressPayload) => void;
  requestRematch: () => void;
  /** Registers the handlers. Returns a function that removes them. */
  subscribe: (handlers: TransportHandlers) => () => void;
};

export function createSocketTransport(socket: RaceSocket): RaceTransport {
  async function ack(send: () => Promise<unknown>): Promise<Result<JoinedRoom>> {
    try {
      return parseJoinResult(await send());
    } catch {
      return err('INTERNAL', NO_REPLY);
    }
  }

  return {
    connect: () =>
      new Promise<void>((resolve) => {
        if (socket.connected) {
          resolve();
          return;
        }
        socket.once('connect', () => {
          resolve();
        });
        socket.connect();
      }),
    disconnect: () => {
      socket.disconnect();
    },
    createRoom: (payload) =>
      ack(() => socket.timeout(ACK_TIMEOUT_MS).emitWithAck('room:create', payload)),
    joinRoom: (payload) =>
      ack(() => socket.timeout(ACK_TIMEOUT_MS).emitWithAck('room:join', payload)),
    leaveRoom: () => {
      socket.emit('room:leave');
    },
    setReady: (ready) => {
      socket.emit('player:ready', { ready });
    },
    sendProgress: (payload) => {
      socket.emit('race:progress', payload);
    },
    requestRematch: () => {
      socket.emit('race:rematch');
    },
    subscribe: (handlers) => {
      const onConnect = () => {
        handlers.connect();
      };
      const onDisconnect = () => {
        handlers.disconnect();
      };
      const onRoomState = (raw: unknown) => {
        const room = parseRoomSnapshot(raw);
        if (room) handlers.roomState(room);
      };
      const onProgress = (raw: unknown) => {
        const progress = parseProgressBroadcast(raw);
        if (progress) handlers.progress(progress);
      };
      const onServerError = (raw: unknown) => {
        const notice = parseServerNotice(raw);
        if (notice) handlers.serverError(notice);
      };
      socket.on('connect', onConnect);
      socket.on('disconnect', onDisconnect);
      socket.on('room:state', onRoomState);
      socket.on('race:progress', onProgress);
      socket.on('server:error', onServerError);
      return () => {
        socket.off('connect', onConnect);
        socket.off('disconnect', onDisconnect);
        socket.off('room:state', onRoomState);
        socket.off('race:progress', onProgress);
        socket.off('server:error', onServerError);
      };
    },
  };
}
