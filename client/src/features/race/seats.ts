import type { RoomSnapshot, SeatId, SeatView } from '@keyclashr/shared';

export const opponentOf = (seatId: SeatId): SeatId => (seatId === 'A' ? 'B' : 'A');

export const findSeat = (room: RoomSnapshot, seatId: SeatId): SeatView | undefined =>
  room.seats.find((seat) => seat.seatId === seatId);

/** The invite link for a room (FR-ROOM-4), on whatever origin the app is served from. */
export const inviteUrl = (code: string): string => `${window.location.origin}/r/${code}`;

// Shared with practice, saved races and stats; kept here so existing imports still work.
export { formatAccuracy, formatDuration, formatWpm } from '../../lib/format';
