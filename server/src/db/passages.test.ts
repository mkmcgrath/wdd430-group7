import { readFileSync } from 'node:fs';
import { DIFFICULTIES, PASSAGE_MAX_CHARS, PASSAGE_MIN_CHARS } from '@keyclashr/shared';
import { describe, expect, it } from 'vitest';
import {
  hashPassageText,
  MIN_SEED_PASSAGES,
  parseSeedPassages,
  SeedDataError,
  type SeedPassage,
} from './passages.js';

const SEED_FILE = new URL('../../prisma/seed-data/passages.json', import.meta.url);
const seedData: unknown = JSON.parse(readFileSync(SEED_FILE, 'utf8'));

const valid = (text: string, difficulty: SeedPassage['difficulty'] = 'EASY'): SeedPassage => ({
  text,
  source: 'KeyClashr team (original)',
  difficulty,
});

const textNumber = (i: number): string => `Passage number ${i} `.padEnd(PASSAGE_MIN_CHARS, 'x');

/** A valid file: MIN_SEED_PASSAGES distinct passages using every difficulty. */
const validFile = (): SeedPassage[] =>
  Array.from({ length: MIN_SEED_PASSAGES }, (_, i) => valid(textNumber(i), DIFFICULTIES[i % 3]));

const problemsOf = (data: unknown): readonly string[] => {
  try {
    parseSeedPassages(data);
  } catch (err: unknown) {
    if (err instanceof SeedDataError) return err.problems;
    throw err;
  }
  return [];
};

describe('the real seed file (§7.6)', () => {
  const passages = parseSeedPassages(seedData);

  it(`has at least ${MIN_SEED_PASSAGES} valid passages`, () => {
    expect(passages.length).toBeGreaterThanOrEqual(MIN_SEED_PASSAGES);
  });

  it.each(DIFFICULTIES)('has a fair share of %s passages', (difficulty) => {
    const count = passages.filter((p) => p.difficulty === difficulty).length;
    expect(count).toBeGreaterThanOrEqual(15);
  });

  it('meets every content rule', () => {
    for (const { text } of passages) {
      expect(text.length).toBeGreaterThanOrEqual(PASSAGE_MIN_CHARS);
      expect(text.length).toBeLessThanOrEqual(PASSAGE_MAX_CHARS);
      expect(text).toMatch(/^[\x20-\x7E]+$/);
      expect(text).not.toMatch(/^\s|\s$|\s{2}/);
    }
  });

  it('has a source on every passage', () => {
    for (const { source } of passages) expect(source.trim()).not.toBe('');
  });
});

describe('parseSeedPassages', () => {
  it('accepts a valid file', () => {
    expect(parseSeedPassages(validFile())).toHaveLength(MIN_SEED_PASSAGES);
  });

  it('rejects a non-array', () => {
    expect(problemsOf({ passages: [] })).toEqual(['seed file must be a JSON array']);
  });

  it('rejects too few passages', () => {
    expect(problemsOf(validFile().slice(0, 3))).toContain(
      `need at least ${MIN_SEED_PASSAGES} passages, found 3`,
    );
  });

  it('rejects a file missing a difficulty', () => {
    const file = validFile().map((p) => ({ ...p, difficulty: 'EASY' as const }));
    expect(problemsOf(file)).toEqual(['no MEDIUM passages', 'no HARD passages']);
  });

  it.each([
    ['too short', 'x'.repeat(PASSAGE_MIN_CHARS - 1)],
    ['too long', 'x'.repeat(PASSAGE_MAX_CHARS + 1)],
    ['an em dash', `${'x'.repeat(PASSAGE_MIN_CHARS)} — y`],
    ['curly quotes', `“${'x'.repeat(PASSAGE_MIN_CHARS)}”`],
    ['an ellipsis character', `${'x'.repeat(PASSAGE_MIN_CHARS)}…`],
    ['a newline', `${'x'.repeat(50)}\n${'x'.repeat(50)}`],
    ['a tab', `${'x'.repeat(50)}\t${'x'.repeat(50)}`],
    ['double spaces', `${'x'.repeat(50)}  ${'x'.repeat(50)}`],
    ['a leading space', ` ${'x'.repeat(PASSAGE_MIN_CHARS)}`],
    ['a trailing space', `${'x'.repeat(PASSAGE_MIN_CHARS)} `],
  ])('rejects a passage with %s', (_label, text) => {
    const file = validFile();
    file[5] = valid(text);
    const problems = problemsOf(file);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.every((p) => p.startsWith('[5] text:'))).toBe(true);
  });

  it('rejects a missing source, a bad difficulty and unknown fields', () => {
    const file: unknown[] = validFile();
    file[0] = { text: 'x'.repeat(PASSAGE_MIN_CHARS), source: ' ', difficulty: 'EASY' };
    file[1] = { text: 'y'.repeat(PASSAGE_MIN_CHARS), source: 'a', difficulty: 'IMPOSSIBLE' };
    file[2] = { text: 'z'.repeat(PASSAGE_MIN_CHARS), source: 'a', difficulty: 'EASY', extra: 1 };
    const problems = problemsOf(file);
    expect(problems.some((p) => p.startsWith('[0] source:'))).toBe(true);
    expect(problems.some((p) => p.startsWith('[1] difficulty:'))).toBe(true);
    expect(problems.some((p) => p.startsWith('[2] entry:'))).toBe(true);
  });

  it('rejects duplicate texts', () => {
    const file = validFile();
    file[9] = { text: textNumber(2), source: 'someone else', difficulty: 'HARD' };
    expect(problemsOf(file)).toEqual(['[9] text: duplicate of entry [2]']);
  });
});

describe('hashPassageText', () => {
  it('is the sha256 hex of the text', () => {
    expect(hashPassageText('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(hashPassageText('abc')).toHaveLength(64);
  });
});
