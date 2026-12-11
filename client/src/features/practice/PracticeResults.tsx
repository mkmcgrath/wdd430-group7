import { practiceResultResponseSchema, type PassageDTO } from '@keyclashr/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router';
import { Button, buttonClasses } from '../../components/ui';
import { formatAccuracy, formatDuration, formatWpm } from '../race/seats';
import { RaceWpmChart } from '../race/wpm/RaceWpmChart';
import { apiClient, isApiClientError } from '../../lib/apiClient';
import { queryKeys } from '../../lib/queryKeys';
import type { PracticeResult } from './practiceClock';

export type PracticeResultsProps = {
  passage: PassageDTO;
  result: PracticeResult;
  onTryAnother: () => void;
  isGuest: boolean;
  isAuthenticated: boolean;
};

export function PracticeResults({
  passage,
  result,
  onTryAnother,
  isGuest,
  isAuthenticated,
}: PracticeResultsProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hasStartedSaving = useRef(false);
  const queryClient = useQueryClient();

  const saveMutation = useMutation({
    mutationFn: () =>
      apiClient('/practice-results', {
        method: 'POST',
        body: result.input,
        schema: practiceResultResponseSchema,
      }),

    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.statsRoot }),
        queryClient.invalidateQueries({ queryKey: queryKeys.myRacesRoot }),
      ]);
    },
  });

  const saveResult = saveMutation.mutate;

  // Automatically save once authentication has been confirmed.
  useEffect(() => {
    if (!isAuthenticated || hasStartedSaving.current) return;

    hasStartedSaving.current = true;
    saveResult();
  }, [isAuthenticated, saveResult]);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const saveError = saveMutation.error
    ? isApiClientError(saveMutation.error)
      ? saveMutation.error.message
      : 'Unable to save your results. Please try again.'
    : null;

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

      <RaceWpmChart series={[{ name: 'You', samples: result.input.wpmSamples }]} />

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

      {isAuthenticated && saveMutation.isPending && (
        <p role="status" className="text-sm text-slate-600">
          Saving your results...
        </p>
      )}

      {isAuthenticated && saveMutation.isSuccess && (
        <p
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 p-4 text-green-800"
        >
          Saved to your stats!
        </p>
      )}

      {isAuthenticated && saveMutation.isError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{saveError}</p>
          <Button
            variant="secondary"
            onClick={() => {
              saveResult();
            }}
            disabled={saveMutation.isPending}
            className="mt-3"
          >
            Retry
          </Button>
        </div>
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
