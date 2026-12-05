import { memo, useMemo } from 'react';
import { VisuallyHidden } from '../../components/ui/VisuallyHidden';
import { cx } from '../../lib/cx';
import {
  buildGlyphs,
  glyphsForWord,
  splitWords,
  wordPhase,
  type Glyph,
  type GlyphState,
  type PassageWord,
} from './glyphs';

export type PassageDisplayProps = {
  /** Full passage text. */
  passage: string;
  /** Index in `passage` where the current word starts (§7.1 `committed`). */
  committed: number;
  /** Characters typed for the current word and not yet committed. */
  input: string;
  className?: string;
};

/**
 * Non-colour cues (NFR-A11Y-4): correct is semibold, untyped is regular, the current
 * character has a solid underline and a caret bar. Errors add red plus a wavy underline.
 */
const ERROR_CLASS =
  'font-semibold text-red-700 underline decoration-wavy decoration-2 decoration-red-700 underline-offset-2';

const GLYPH_CLASS = {
  correct: 'font-semibold text-slate-900',
  untyped: 'font-normal text-slate-600',
  current:
    'font-normal text-slate-900 underline decoration-solid decoration-2 decoration-slate-900 underline-offset-2',
  error: ERROR_CLASS,
  extra: ERROR_CLASS,
} as const satisfies Record<GlyphState, string>;

/** Caret drawn outside the box so the line does not shift as it moves. */
const CARET_CLASS = '[box-shadow:-2px_0_0_var(--color-slate-900)]';

/**
 * Passage with per-character states.
 * Assistive tech gets the passage once, as plain text. Styled spans are hidden (NFR-A11Y-5).
 * Words that are fully committed or not yet reached are memoised (NFR-PERF-4).
 */
export function PassageDisplay({ passage, committed, input, className }: PassageDisplayProps) {
  const words = useMemo(() => splitWords(passage), [passage]);
  const extras = buildGlyphs(passage, committed, input).filter((glyph) => glyph.state === 'extra');

  return (
    <p className={cx('font-mono text-xl leading-relaxed text-slate-900', className)}>
      <VisuallyHidden>{passage}</VisuallyHidden>
      <span
        aria-hidden="true"
        className="whitespace-pre-wrap wrap-break-word"
        data-passage-visual=""
      >
        {words.map((word) => (
          <PassageWord
            key={word.start}
            word={word}
            passage={passage}
            committed={committed}
            input={input}
          />
        ))}
        {extras.map((glyph) => (
          <CharGlyph key={glyph.index} glyph={glyph} />
        ))}
      </span>
    </p>
  );
}

type PassageWordProps = {
  word: PassageWord;
  passage: string;
  committed: number;
  input: string;
};

function passageWordPropsAreEqual(prev: PassageWordProps, next: PassageWordProps): boolean {
  if (
    prev.passage !== next.passage ||
    prev.word.start !== next.word.start ||
    prev.word.text !== next.word.text
  ) {
    return false;
  }

  const prevPhase = wordPhase(prev.word, prev.passage, prev.committed, prev.input);
  const nextPhase = wordPhase(next.word, next.passage, next.committed, next.input);
  if (prevPhase !== nextPhase) return false;
  // Done and pending words do not depend on the live input, so a keystroke can skip them.
  if (nextPhase !== 'active') return true;
  return prev.committed === next.committed && prev.input === next.input;
}

const PassageWord = memo(function PassageWord({
  word,
  passage,
  committed,
  input,
}: PassageWordProps) {
  const glyphs = glyphsForWord(passage, word, committed, input);
  return (
    <span>
      {glyphs.map((glyph) => (
        <CharGlyph key={glyph.index} glyph={glyph} />
      ))}
    </span>
  );
}, passageWordPropsAreEqual);

function CharGlyph({ glyph }: { glyph: Glyph }) {
  return (
    <span
      aria-hidden="true"
      data-state={glyph.state}
      data-caret={glyph.caret ? 'true' : undefined}
      className={cx(GLYPH_CLASS[glyph.state], glyph.caret && CARET_CLASS)}
    >
      {glyph.char}
    </span>
  );
}
