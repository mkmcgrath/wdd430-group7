import type { PassageDTO } from '@keyclashr/shared';
import { describe, expect, it, vi } from 'vitest';
import { pickRandomPassage, type PickMatching } from './passageService.js';

const passage = (id: string): PassageDTO => ({
  id,
  text: 'The quick brown fox jumps over the lazy dog.',
  source: 'KeyClashr team',
  difficulty: 'EASY',
  charCount: 44,
});

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('pickRandomPassage', () => {
  it('with no query, picks from every passage', async () => {
    const pick = vi.fn<PickMatching>(() => Promise.resolve(passage(A)));
    await expect(pickRandomPassage(pick)).resolves.toEqual(passage(A));
    expect(pick).toHaveBeenCalledExactlyOnceWith({});
  });

  it('passes the difficulty filter through', async () => {
    const pick = vi.fn<PickMatching>(() => Promise.resolve(passage(A)));
    await pickRandomPassage(pick, { difficulty: 'HARD' });
    expect(pick).toHaveBeenCalledExactlyOnceWith({ difficulty: 'HARD' });
  });

  it('excludes the given passage (rematch / next passage, §7.6)', async () => {
    const pick = vi.fn<PickMatching>(() => Promise.resolve(passage(B)));
    await expect(pickRandomPassage(pick, { exclude: A, difficulty: 'MEDIUM' })).resolves.toEqual(
      passage(B),
    );
    expect(pick).toHaveBeenCalledExactlyOnceWith({ difficulty: 'MEDIUM', notId: A });
  });

  it('falls back to the excluded passage when it is the only match', async () => {
    const pick = vi.fn<PickMatching>(({ notId }) =>
      Promise.resolve(notId === undefined ? passage(A) : null),
    );
    await expect(pickRandomPassage(pick, { exclude: A, difficulty: 'HARD' })).resolves.toEqual(
      passage(A),
    );
    expect(pick).toHaveBeenNthCalledWith(1, { difficulty: 'HARD', notId: A });
    expect(pick).toHaveBeenNthCalledWith(2, { difficulty: 'HARD' });
  });

  it('resolves null when nothing matches the difficulty, even after the fallback', async () => {
    const pick = vi.fn<PickMatching>(() => Promise.resolve(null));
    await expect(pickRandomPassage(pick, { exclude: A })).resolves.toBeNull();
    expect(pick).toHaveBeenCalledTimes(2);
  });
});
