/**
 * Pure view model for the passage (NFR-A11Y-4, NFR-PERF-4).
 * The typing engine owns input rules; this only classifies characters for display.
 */

export type GlyphState = 'correct' | 'current' | 'untyped' | 'error' | 'extra';

export type Glyph = {
  /** Passage index, or `passage.length + n` for characters typed past the end. */
  index: number;
  char: string;
  state: GlyphState;
  /** The character the player must type or fix next. */
  caret: boolean;
};

export type PassageWord = {
  /** Word text, including its trailing space when the passage has one. */
  text: string;
  start: number;
};

/** Whether a word's glyphs can change on the next keystroke. Done and pending words cannot. */
export type WordPhase = 'done' | 'active' | 'pending';

/** `committed` is the index where the current word starts. Out-of-range values clamp. */
function clampCommitted(committed: number, passageLength: number): number {
  if (!Number.isFinite(committed)) return 0;
  const index = Math.floor(committed);
  if (index <= 0) return 0;
  if (index >= passageLength) return passageLength;
  return index;
}

export function splitWords(passage: string): PassageWord[] {
  const words: PassageWord[] = [];
  let start = 0;

  for (let index = 0; index < passage.length; index += 1) {
    if (passage[index] !== ' ') continue;
    words.push({ text: passage.slice(start, index + 1), start });
    start = index + 1;
  }

  if (start < passage.length) {
    words.push({ text: passage.slice(start), start });
  }

  return words;
}

/**
 * Offset into `input` of the first character that is not a correct continuation.
 * Characters typed after that are errors too, even if they happen to match (must-fix, §7.1).
 */
function firstMismatchOffset(passage: string, committed: number, input: string): number | null {
  const start = clampCommitted(committed, passage.length);

  for (let offset = 0; offset < input.length; offset += 1) {
    const typed = input[offset];
    if (typed === undefined) return null;
    const expected = passage[start + offset];
    if (expected === undefined || typed !== expected) return offset;
  }

  return null;
}

export function hasTypingError(passage: string, committed: number, input: string): boolean {
  return firstMismatchOffset(passage, committed, input) !== null;
}

export function buildGlyphs(passage: string, committed: number, input: string): Glyph[] {
  const start = clampCommitted(committed, passage.length);
  const mismatch = firstMismatchOffset(passage, start, input);
  const glyphs: Glyph[] = [];

  for (let index = 0; index < passage.length; index += 1) {
    const char = passage[index];
    if (char === undefined) continue;
    glyphs.push(glyphForPassageChar(char, index, start, input.length, mismatch));
  }

  if (start + input.length > passage.length) {
    const extraFrom = Math.max(0, passage.length - start);
    for (let offset = extraFrom; offset < input.length; offset += 1) {
      const char = input[offset];
      if (char === undefined) continue;
      glyphs.push({
        index: passage.length + (offset - extraFrom),
        char,
        state: 'extra',
        caret: mismatch === offset,
      });
    }
  }

  return glyphs;
}

export function glyphsForWord(
  passage: string,
  word: PassageWord,
  committed: number,
  input: string,
): Glyph[] {
  const end = word.start + word.text.length;
  return buildGlyphs(passage, committed, input).filter(
    (glyph) => glyph.index >= word.start && glyph.index < end,
  );
}

export function wordPhase(
  word: PassageWord,
  passage: string,
  committed: number,
  input: string,
): WordPhase {
  const start = clampCommitted(committed, passage.length);
  if (word.start + word.text.length <= start) return 'done';

  const mismatch = firstMismatchOffset(passage, start, input);
  // No mismatch: the next untyped character is the caret, so it belongs to the active range.
  const influenceEnd = mismatch === null ? start + input.length + 1 : start + input.length;
  if (word.start >= influenceEnd) return 'pending';
  return 'active';
}

function glyphForPassageChar(
  char: string,
  index: number,
  start: number,
  inputLength: number,
  mismatch: number | null,
): Glyph {
  if (index < start) {
    return { index, char, state: 'correct', caret: false };
  }

  const offset = index - start;
  if (offset < inputLength) {
    if (mismatch === null || offset < mismatch) {
      return { index, char, state: 'correct', caret: false };
    }
    return { index, char, state: 'error', caret: offset === mismatch };
  }

  if (mismatch === null && offset === inputLength) {
    return { index, char, state: 'current', caret: true };
  }

  return { index, char, state: 'untyped', caret: false };
}
