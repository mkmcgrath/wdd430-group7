import { describe, expect, it } from 'vitest';
import {
  buildGlyphs,
  hasTypingError,
  splitWords,
  wordPhase,
  type Glyph,
  type PassageWord,
} from './glyphs';

function paint(glyphs: Glyph[]): string {
  return glyphs
    .map((glyph) => {
      const shown = glyph.char === ' ' ? '␣' : glyph.char;
      return `${glyph.state}${glyph.caret ? '^' : ''}:${shown}`;
    })
    .join(' ');
}

function wordAt(words: PassageWord[], index: number): PassageWord {
  const word = words[index];
  if (!word) throw new Error(`missing word ${index}`);
  return word;
}

describe('splitWords', () => {
  it('keeps the trailing space on every word but the last', () => {
    expect(splitWords('ab cd')).toEqual([
      { text: 'ab ', start: 0 },
      { text: 'cd', start: 3 },
    ]);
  });

  it('returns one word when there is no space', () => {
    expect(splitWords('ab')).toEqual([{ text: 'ab', start: 0 }]);
  });

  it('returns nothing for an empty passage', () => {
    expect(splitWords('')).toEqual([]);
  });
});

describe('buildGlyphs', () => {
  it('puts the caret on the first character when nothing has been typed', () => {
    expect(paint(buildGlyphs('ab', 0, ''))).toBe('current^:a untyped:b');
  });

  it('marks the matched prefix correct and the next character current', () => {
    expect(paint(buildGlyphs('ab', 0, 'a'))).toBe('correct:a current^:b');
  });

  it('has no caret once the passage is complete', () => {
    expect(paint(buildGlyphs('ab', 0, 'ab'))).toBe('correct:a correct:b');
  });

  it('marks a mismatch, and everything typed after it, as an error', () => {
    expect(paint(buildGlyphs('hello', 0, 'hxllo'))).toBe(
      'correct:h error^:e error:l error:l error:o',
    );
  });

  it('shows characters typed past the end without a passage character to replace', () => {
    expect(paint(buildGlyphs('ab', 0, 'abXY'))).toBe('correct:a correct:b extra^:X extra:Y');
  });

  it('treats text before committed as already correct', () => {
    expect(paint(buildGlyphs('ab cd', 3, 'c'))).toBe(
      'correct:a correct:b correct:␣ correct:c current^:d',
    );
  });

  it('clamps a committed index that is out of range', () => {
    expect(paint(buildGlyphs('ab', Number.NaN, ''))).toBe('current^:a untyped:b');
    expect(paint(buildGlyphs('ab', -4, ''))).toBe('current^:a untyped:b');
    expect(paint(buildGlyphs('ab', 9, ''))).toBe('correct:a correct:b');
  });
});

describe('hasTypingError', () => {
  it('is false for an empty or exact input', () => {
    expect(hasTypingError('hello', 0, '')).toBe(false);
    expect(hasTypingError('hello', 0, 'hello')).toBe(false);
  });

  it('is true when the input diverges or runs past the passage', () => {
    expect(hasTypingError('hello', 0, 'hx')).toBe(true);
    expect(hasTypingError('ab', 0, 'abX')).toBe(true);
  });
});

describe('wordPhase', () => {
  const passage = 'ab cd';
  const words = splitWords(passage);
  const first = wordAt(words, 0);
  const second = wordAt(words, 1);

  it('activates only the word that contains the caret', () => {
    expect(wordPhase(first, passage, 0, '')).toBe('active');
    expect(wordPhase(second, passage, 0, '')).toBe('pending');
  });

  it('marks a word done once committed moves past it', () => {
    expect(wordPhase(first, passage, 3, '')).toBe('done');
    expect(wordPhase(second, passage, 3, '')).toBe('active');
  });

  it('activates the following word when an error spills into it', () => {
    expect(wordPhase(second, passage, 0, 'abXYz')).toBe('active');
  });

  it('marks every word done when the passage is finished', () => {
    expect(wordPhase(first, passage, passage.length, '')).toBe('done');
    expect(wordPhase(second, passage, passage.length, '')).toBe('done');
  });
});
