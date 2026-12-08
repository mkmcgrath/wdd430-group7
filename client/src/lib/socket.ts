import type { ClientToServerEvents, ServerToClientEvents } from '@keyclashr/shared';
import { io, type Socket } from 'socket.io-client';

/** The typed Socket.IO client (§14). */
export type RaceSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: RaceSocket | null = null;

/**
 * The app's single Socket.IO client (§15.3). Created on first use, never at import time, and
 * with `autoConnect: false`: the race store connects it on the room page and disconnects it
 * when the player leaves. Same origin, so the session cookie is sent (§9).
 */
export function getSocket(): RaceSocket {
  socket ??= io({ autoConnect: false });
  return socket;
}
