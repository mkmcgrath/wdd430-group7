import type { PassageDTO } from '@keyclashr/shared';
import { useEffect, useRef } from 'react';
import { Button, ProgressTrack } from '../../components/ui';
import { formatAccuracy, formatWpm } from '../race/seats';
import { formatClock } from '../race/useServerNow';
import { hasTypingError, PassageDisplay, TypingInput } from '../typing';
import { PracticeResults } from './PracticeResults';
import { usePracticeRun } from './usePracticeRun';

/** Keeps the passage box the same height as its loading skeleton (FR-SOLO-1, NFR-PERF-2). */
export const PASSAGE_BOX_CLASS = 'min-h-32';

export type PracticeSessionProps = {
  passage: PassageDTO;
  /** FR-SOLO-7: reset this passage. The page remounts the session, so nothing is submitted. */
  onRestart: () => void;
  /** FR-SOLO-4: load a different passage. */
  onTryAnother: () => void;
  /** FR-SOLO-6: guests are told how to save results. */
  isGuest: boolean;
  isAuthenticated: boolean;
};

/** One attempt at a passage: live typing (FR-SOLO-2/3), Restart (FR-SOLO-7), then results. */
export function PracticeSession({
  passage,
  onRestart,
  onTryAnother,
  isGuest,
  isAuthenticated,
}: PracticeSessionProps) {
  const run = usePracticeRun(passage);
  const { finished, started } = run;
  const inputRef = useRef<HTMLInputElement>(null);

  // Ready to type as soon as the passage is on screen, and again after a restart.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // FR-SOLO-7: Esc restarts from anywhere on the page while typing.
  useEffect(() => {
    if (finished || !started) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onRestart();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [finished, started, onRestart]);

  if (run.result !== null) {
    return (
      <PracticeResults
        passage={passage}
        result={run.result}
        onTryAnother={onTryAnother}
        isGuest={isGuest}
        isAuthenticated={isAuthenticated}
      />
    );
  }

  const percent = passage.charCount === 0 ? 0 : (run.position / passage.charCount) * 100;
  const wpmText = formatWpm(run.liveWpm);

  return (
    <div className="flex flex-col gap-6">
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        <LiveStat label="Time" value={formatClock(run.elapsedMs / 1000)} />
        <LiveStat label="WPM" value={wpmText} />
        <LiveStat label="Accuracy" value={formatAccuracy(run.liveAccuracy)} />
      </dl>

      <ProgressTrack
        label="Progress"
        value={percent}
        valueText={`${String(Math.round(percent))} percent, ${wpmText} words per minute`}
      />

      <PassageDisplay
        passage={passage.text}
        committed={run.committed}
        input={run.input}
        className={PASSAGE_BOX_CLASS}
      />

      <div className="flex flex-col gap-3">
        <TypingInput
          ref={inputRef}
          label="Type the passage"
          value={run.input}
          onChange={run.handleInputChange}
          onKeyDown={run.handleKeyDown}
          invalid={hasTypingError(passage.text, run.committed, run.input)}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            {started
              ? 'Press Esc to restart this passage.'
              : 'The timer starts when you type the first character.'}
          </p>
          <Button variant="secondary" onClick={onRestart}>
            Restart
          </Button>
        </div>
      </div>

      <p className="text-sm text-slate-600">Passage: {passage.source}</p>
    </div>
  );
}

function LiveStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">{value}</dd>
    </div>
  );
}
