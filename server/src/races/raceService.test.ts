import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import type { PassageDTO } from '@keyclashr/shared';
import { playDuel } from '../test/duel.js';
import { toDuelRecord, toRaceCreateInput, type CompletedDuel } from './raceService.js';

const passage: PassageDTO = {
  id: '00000000-0000-4000-8000-000000000001',
  text: 'a'.repeat(100),
  charCount: 100,
  difficulty: 'EASY',
  source: 'Test',
};
const alice = { displayName: 'Alice', userId: '00000000-0000-4000-8000-0000000000a1' };
const guest = { displayName: 'Bobby', userId: null };

describe('toDuelRecord', () => {
  it('maps a finished duel to one Race and two participant rows', () => {
    const { room } = playDuel(passage, alice, guest, { aMs: 20_000, bMs: 25_000 });
    const record = toDuelRecord(room);

    expect(record.passageId).toBe(passage.id);
    expect(record.startedAt).toEqual(new Date(room.startedAt));
    // The duel ends with its last finisher (B, 25 s in).
    expect(record.endedAt).toEqual(new Date(room.startedAt + 25_000));
    expect(record.participants).toHaveLength(2);

    const [a, b] = record.participants;
    expect(a).toMatchObject({
      userId: alice.userId,
      displayName: 'Alice',
      isGuest: false,
      place: 1,
      result: 'WIN',
      status: 'FINISHED',
      durationMs: 20_000,
      wpm: 60,
      accuracy: 100 / 103,
      charsTyped: 100,
      totalKeystrokes: 103,
      errorKeystrokes: 3,
    });
    expect(b).toMatchObject({
      userId: null,
      displayName: 'Bobby',
      isGuest: true,
      place: 2,
      result: 'LOSS',
      durationMs: 25_000,
      wpm: 48,
      charsTyped: 100,
      totalKeystrokes: 107,
      errorKeystrokes: 7,
    });
    // Samples are exactly what the players saw on the results screen.
    expect(a?.wpmSamples).toEqual(room.results.participants[0]?.wpmSamples);
    expect(a?.wpmSamples.at(-1)).toEqual({ t: 20, wpm: 60 });
  });

  it('matches result rows to participants by seat, not by array position', () => {
    const { room } = playDuel(passage, alice, guest);
    const swapped: CompletedDuel = {
      ...room,
      results: { ...room.results, participants: [...room.results.participants].reverse() },
    };
    const record = toDuelRecord(swapped);
    expect(record.participants.map((p) => [p.displayName, p.userId])).toEqual([
      ['Bobby', null],
      ['Alice', alice.userId],
    ]);
  });

  it.each([
    ['a wpm above 300', { wpm: 301 }],
    ['a zero duration', { durationMs: 0 }],
    ['an accuracy above 1', { accuracy: 1.01 }],
    [
      'more than 600 wpm samples',
      { wpmSamples: Array.from({ length: 601 }, () => ({ t: 1, wpm: 1 })) },
    ],
    ['a negative sample', { wpmSamples: [{ t: -1, wpm: 10 }] }],
  ])('rejects %s (§12.3)', (_label, override) => {
    const { room } = playDuel(passage, alice, guest);
    const [first, second] = room.results.participants;
    if (!first || !second) throw new Error('Expected two results');
    const broken: CompletedDuel = {
      ...room,
      results: { ...room.results, participants: [{ ...first, ...override }, second] },
    };
    expect(() => toDuelRecord(broken)).toThrow(ZodError);
  });

  it('rejects more errors than keystrokes', () => {
    const { room } = playDuel(passage, alice, guest);
    const [a, b] = room.participants;
    const broken: CompletedDuel = {
      ...room,
      participants: [
        { ...a, progress: { ...a.progress, totalKeystrokes: 2, errorKeystrokes: 3 } },
        b,
      ],
    };
    expect(() => toDuelRecord(broken)).toThrow(ZodError);
  });

  it('rejects a registered seat whose user id is not a uuid', () => {
    const { room } = playDuel(passage, { displayName: 'Alice', userId: 'not-a-uuid' }, guest);
    expect(() => toDuelRecord(room)).toThrow(ZodError);
  });
});

describe('toRaceCreateInput', () => {
  it('builds one nested create: the Race plus both participants', () => {
    const { room } = playDuel(passage, alice, guest);
    const input = toRaceCreateInput(toDuelRecord(room));

    expect(input).toMatchObject({
      mode: 'DUEL',
      passage: { connect: { id: passage.id } },
      startedAt: new Date(room.startedAt),
    });
    const rows = input.participants?.create;
    if (!Array.isArray(rows)) throw new Error('Expected a list of participant rows');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ user: { connect: { id: alice.userId } }, isGuest: false });
    // A guest row has no user relation at all (userId stays null in the database).
    expect(rows[1]).not.toHaveProperty('user');
    expect(rows[1]).toMatchObject({ isGuest: true, displayName: 'Bobby', place: 2 });
  });
});
