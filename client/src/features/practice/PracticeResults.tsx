import type { PassageDTO } from '@keyclashr/shared';
import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router';
import { Button, buttonClasses } from '../../components/ui';
import { formatAccuracy, formatDuration, formatWpm } from '../race/seats';
import type { PracticeResult } from './practiceClock';

export type PracticeResultsProps = {
  passage: PassageDTO;
  result: PracticeResult;
  onTryAnother: () => void;
  isGuest: boolean;
};

/**
 * FR-SOLO-4: WPM, accuracy and time, Try another passage and Back home.
 * FR-SOLO-6: the guest prompt. Saving for logged-in users (FR-SOLO-5) is T-B-5, which posts
 * `result.input`. The WPM-over-time chart from `result.input.wpmSamples` is T-C-1.
 */
export function PracticeResults({ passage, result, onTryAnother, isGuest }: PracticeResultsProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The typing input is gone, so move focus to the results; this also announces them.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl font-semibold text-slate-900 focus:outline-none"
      >
        Finished!
      </h2>

      <dl className="grid grid-cols-3 gap-4">
        <ResultStat label="WPM" value={formatWpm(result.wpm)} />
        <ResultStat label="Accuracy" value={formatAccuracy(result.accuracy)} />
        <ResultStat label="Time" value={formatDuration(result.input.durationMs)} />
      </dl>

      <p className="text-sm text-slate-600">Passage: {passage.source}</p>

      {isGuest && (
        <p className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-slate-900">
          <Link to="/login" className="font-medium text-blue-800 underline">
            Log in
          </Link>{' '}
          or{' '}
          <Link to="/register" className="font-medium text-blue-800 underline">
            create an account
          </Link>{' '}
          to save your results.
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button onClick={onTryAnother}>Try another passage</Button>
        <Link to="/" className={buttonClasses({ variant: 'secondary' })}>
          Back home
        </Link>
      </div>
    </section>
  );
}

function ResultStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col rounded-lg border border-slate-200 p-4">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">{value}</dd>
    </div>
  );
}
