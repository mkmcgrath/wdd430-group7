import { describe, expect, it } from 'vitest';
import {
  parseJoinResult,
  parseProgressBroadcast,
  parseRoomSnapshot,
  parseServerNotice,
} from './transport';
import { joined, racingRoom, waitingRoom } from './testFixtures';

describe('transport parsing (server data is external input, §16.2)', () => {
  it('accepts a valid join ack', () => {
    const reply = { ok: true, data: joined(waitingRoom()) };
    expect(parseJoinResult(reply)).toEqual(reply);
  });

  it('accepts a join error with a known code', () => {
    const reply = { ok: false, error: { code: 'ROOM_FULL', message: 'full' } };
    expect(parseJoinResult(reply)).toEqual(reply);
  });

  it('turns a malformed ack into an INTERNAL error', () => {
    for (const raw of [undefined, 'nope', { ok: true }, { ok: false, error: { code: 'WAT' } }]) {
      const result = parseJoinResult(raw);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error.code).toBe('INTERNAL');
    }
  });

  it('parses snapshots and rejects malformed ones', () => {
    expect(parseRoomSnapshot(racingRoom())).toEqual(racingRoom());
    expect(parseRoomSnapshot({ ...waitingRoom(), phase: 'dancing' })).toBeNull();
  });

  it('parses progress broadcasts and server errors', () => {
    const progress = { seatId: 'B', position: 3, wpm: 40, finished: false };
    expect(parseProgressBroadcast(progress)).toEqual(progress);
    expect(parseProgressBroadcast({ ...progress, position: -1 })).toBeNull();
    expect(parseServerNotice({ code: 'RATE_LIMITED', message: 'slow' })).toEqual({
      code: 'RATE_LIMITED',
      message: 'slow',
    });
    expect(parseServerNotice({ code: 'NOPE', message: 'x' })).toBeNull();
  });
});
