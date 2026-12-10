import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { Server } from 'socket.io';
import {
  ROOM_CREATE_PER_MIN,
  SOCKET_EVENTS_PER_SEC,
  RATE_LIMIT_WINDOW_MS,
  roomCreatePayloadSchema,
  roomJoinPayloadSchema,
  playerReadyPayloadSchema,
  progressPayloadSchema,
  err,
  type Ack,
  type JoinedRoom,
  type Result,
} from '@keyclashr/shared';
import type { ResolveSession } from '../auth/session.js';
import { RoomManager, type RoomManagerOptions } from './RoomManager.js';
import type { RoomServer, RoomSocket } from './types.js';

export type RealtimeOptions = RoomManagerOptions & {
  resolveSession: ResolveSession;
  /** Same one-hop trust model as Express on Render. */
  trustProxy: boolean;
};

export function sameOrigin(request: Pick<IncomingMessage, 'headers'>): boolean {
  const origin = request.headers.origin;
  if (!origin) return true; // Non-browser clients have no Origin header.
  try {
    const url = new URL(origin);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') && url.host === request.headers.host
    );
  } catch {
    return false;
  }
}

export function clientAddress(request: IncomingMessage, trustProxy: boolean): string {
  const forwarded = request.headers['x-forwarded-for'];
  // The rightmost address is the client of the one trusted proxy, not the
  // attacker-controlled leftmost value in an arbitrarily long forwarded chain.
  const candidate = typeof forwarded === 'string' ? forwarded.split(',').at(-1)?.trim() : undefined;
  return trustProxy && candidate && isIP(candidate)
    ? candidate
    : (request.socket.remoteAddress ?? 'unknown');
}

export function createRealtimeServer(
  httpServer: HttpServer,
  options: RealtimeOptions,
): {
  io: RoomServer;
  manager: RoomManager;
  close: () => Promise<void>;
} {
  const io: RoomServer = new Server(httpServer, {
    serveClient: false,
    allowRequest: (request, callback) => {
      callback(null, sameOrigin(request));
    },
  });
  const manager = new RoomManager(io, options);
  const now = options.now ?? Date.now;
  const creates = new Map<string, { count: number; resetsAt: number }>();
  const cleanup = setInterval(() => {
    for (const [address, window] of creates) if (window.resetsAt <= now()) creates.delete(address);
  }, RATE_LIMIT_WINDOW_MS);
  cleanup.unref();

  io.use((socket, next) => {
    socket.data = { userId: null, username: null, roomCode: null, seatId: null };
    void options
      .resolveSession(socket.request.headers.cookie)
      .then((identity) => {
        if (identity) {
          socket.data.userId = identity.userId;
          socket.data.username = identity.username;
        }
        next();
      })
      .catch(() => {
        options.logger.error('socket session lookup failed');
        next(new Error('Unable to authenticate connection'));
      });
  });

  io.on('connection', (socket) => {
    let eventCount = 0;
    let resetsAt = now() + 1000;
    socket.use((_packet, next) => {
      if (now() >= resetsAt) {
        eventCount = 0;
        resetsAt = now() + 1000;
      }
      if (++eventCount > SOCKET_EVENTS_PER_SEC) return; // Drop excess packets (§7.3).
      next();
    });
    const respond = (result: Result<JoinedRoom>, ack?: Ack<JoinedRoom>) => {
      if (typeof ack === 'function') ack(result);
      else if (!result.ok) socket.emit('server:error', result.error);
    };
    const requireAck = (ack?: Ack<JoinedRoom>): boolean => {
      if (typeof ack === 'function') return true;
      socket.emit('server:error', {
        code: 'INVALID_PAYLOAD',
        message: 'An acknowledgement callback is required',
      });
      return false;
    };
    socket.on('room:create', (payload: unknown, ack?: Ack<JoinedRoom>) => {
      if (!requireAck(ack)) return;
      const address = clientAddress(socket.request, options.trustProxy);
      let window = creates.get(address);
      if (!window || window.resetsAt <= now()) {
        window = { count: 0, resetsAt: now() + RATE_LIMIT_WINDOW_MS };
        creates.set(address, window);
      }
      if (++window.count > ROOM_CREATE_PER_MIN) {
        respond(err('RATE_LIMITED', 'Too many rooms created. Try again later'), ack);
        return;
      }
      const parsed = (
        socket.data.userId === null
          ? roomCreatePayloadSchema
          : roomCreatePayloadSchema.omit({ nickname: true })
      ).safeParse(payload);
      if (!parsed.success) {
        respond(err('INVALID_PAYLOAD', 'Invalid room payload'), ack);
        return;
      }
      const name = displayName(socket, parsed.data);
      if (!name) {
        respond(err('INVALID_PAYLOAD', 'A nickname is required for guests'), ack);
        return;
      }
      respond(manager.create(socket, name), ack);
    });
    socket.on('room:join', (payload: unknown, ack?: Ack<JoinedRoom>) => {
      if (!requireAck(ack)) return;
      const parsed = (
        socket.data.userId === null
          ? roomJoinPayloadSchema
          : roomJoinPayloadSchema.omit({ nickname: true })
      ).safeParse(payload);
      if (!parsed.success) {
        respond(err('INVALID_PAYLOAD', 'Invalid room payload'), ack);
        return;
      }
      respond(manager.join(socket, parsed.data, displayName(socket, parsed.data)), ack);
    });
    socket.on('room:leave', () => {
      manager.leave(socket);
    });
    socket.on('player:ready', (payload: unknown) => {
      const parsed = playerReadyPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('server:error', { code: 'INVALID_PAYLOAD', message: 'Invalid ready payload' });
        return;
      }
      void manager.ready(socket, parsed.data.ready).catch(() => {
        options.logger.error('room ready handler failed');
        socket.emit('server:error', { code: 'INTERNAL', message: 'Unable to update readiness' });
      });
    });
    socket.on('race:progress', (payload: unknown) => {
      const parsed = progressPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit('server:error', {
          code: 'INVALID_PAYLOAD',
          message: 'Invalid progress payload',
        });
        return;
      }
      manager.progress(socket, parsed.data);
    });
    socket.on('race:rematch', () => {
      void manager.rematch(socket).catch(() => {
        options.logger.error('room rematch handler failed');
        socket.emit('server:error', {
          code: 'INTERNAL',
          message: 'Unable to start a rematch. Try again',
        });
      });
    });
    socket.on('disconnect', () => {
      manager.disconnect(socket);
    });
  });

  let closing: Promise<void> | undefined;
  return {
    io,
    manager,
    close: () => {
      closing ??= new Promise<void>((resolve) => {
        clearInterval(cleanup);
        creates.clear();
        manager.close();
        void io.close(() => {
          resolve();
        });
      });
      return closing;
    },
  };
}

function displayName(socket: RoomSocket, payload: object): string | null {
  if (socket.data.userId !== null) return socket.data.username;
  return 'nickname' in payload && typeof payload.nickname === 'string' ? payload.nickname : null;
}
