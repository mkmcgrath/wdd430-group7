import { accuracy, wpm, type RoomSnapshot, type RoomSnapshotOf } from '@keyclashr/shared';
import type { Room } from './roomMachine.js';

/** Explicit projection: never expose user IDs, tokens or internal participant data. */
export function snapshot(room: Room, now: number): RoomSnapshot {
  const base = {
    code: room.code,
    serverNow: now,
    seats: room.seats.map(({ seatId, displayName, isGuest, ready, connection, graceEndsAt }) => ({
      seatId,
      displayName,
      isGuest,
      ready,
      connection,
      graceEndsAt,
    })),
  };
  switch (room.phase) {
    case 'waiting':
    case 'lobby':
      return { ...base, phase: room.phase };
    case 'countdown':
      return { ...base, phase: room.phase, passage: room.passage, startsAt: room.startsAt };
    case 'racing': {
      const progress: RoomSnapshotOf<'racing'>['progress'] = {};
      for (const p of room.participants) {
        const durationMs = (p.endedAt ?? now) - room.startedAt;
        const finished = p.status === 'FINISHED';
        progress[p.seat.seatId] = {
          position: p.progress.position,
          wpm: wpm(p.progress.position, durationMs),
          finished,
          ...(finished && {
            finishStats: {
              durationMs,
              accuracy: accuracy(p.progress.totalKeystrokes, p.progress.errorKeystrokes),
            },
          }),
        };
      }
      return {
        ...base,
        phase: room.phase,
        passage: room.passage,
        startedAt: room.startedAt,
        endsAt: room.endsAt,
        progress,
      };
    }
    case 'results':
      return {
        ...base,
        phase: room.phase,
        passage: room.passage,
        results: room.results,
        rematchRequestedBy: [...room.rematchRequestedBy],
      };
    case 'closed':
      throw new Error('Closed rooms have no public snapshot');
  }
}
