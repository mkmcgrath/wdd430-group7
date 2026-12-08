import type { RoomSnapshot, SeatId, SeatView } from '@keyclashr/shared';

export const opponentOf = (seatId: SeatId): SeatId => (seatId === 'A' ? 'B' : 'A');

export const findSeat = (room: RoomSnapshot, seatId: SeatId): SeatView | undefined =>
  room.seats.find((seat) => seat.seatId === seatId);

/** The invite link for a room (FR-ROOM-4), on whatever origin the app is served from. */
export const inviteUrl = (code: string): string => `${window.location.origin}/r/${code}`;

/** WPM is stored as a float and shown as an integer (§7.2). */
export const formatWpm = (wpm: number): string => String(Math.round(wpm));

/** Accuracy is stored 0–1 and shown as a percentage with 1 decimal (§7.2). */
export const formatAccuracy = (accuracy: number): string => `${(accuracy * 100).toFixed(1)}%`;

/** Race time in seconds with 1 decimal (FR-RES-1). */
export const formatDuration = (durationMs: number): string => `${(durationMs / 1000).toFixed(1)} s`;
