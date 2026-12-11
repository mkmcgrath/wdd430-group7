import { useParams } from 'react-router';
import { PageHeading } from '../app/PageHeading';
import { ErrorState, Skeleton } from '../components/ui';
import { isApiClientError } from '../lib/apiClient';
import { usePageTitle } from '../lib/usePageTitle';
import { useSavedRace } from '../features/race/useSavedRace';
import { formatAccuracy, formatDuration, formatWpm } from '../features/race/seats';
import { RaceWpmChart } from '../features/race/wpm/RaceWpmChart';

const RESULT_LABEL = {
  WIN: 'Win',
  LOSS: 'Loss',
  DRAW: 'Draw',
} as const;

const STATUS_LABEL = {
  FINISHED: 'Finished',
  DNF: 'Did not finish',
  FORFEIT: 'Forfeit',
} as const;

export default function SavedRacePage() {
  usePageTitle('Race result');

  const { id = '' } = useParams();
  const raceQuery = useSavedRace(id);

  if (raceQuery.isPending) {
    return (
      <section className="flex flex-col gap-6">
        <PageHeading>Race result</PageHeading>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </section>
    );
  }

  if (raceQuery.isError) {
    const notFound = isApiClientError(raceQuery.error) && raceQuery.error.status === 404;

    return (
      <section className="flex flex-col gap-6">
        <PageHeading>Race result</PageHeading>
        <ErrorState
          title={notFound ? 'Race not found' : "Couldn't load race"}
          message={raceQuery.error.message}
          onRetry={() => void raceQuery.refetch()}
        />
      </section>
    );
  }

  const race = raceQuery.data;
  const participants = [...race.participants].sort(
    (a, b) => (a.place ?? Infinity) - (b.place ?? Infinity),
  );

  return (
    <section className="flex flex-col gap-6">
      <PageHeading>Race result</PageHeading>

      <div className="rounded-lg border border-slate-200 p-5">
        <h2 className="text-lg font-semibold text-slate-900">
          {race.mode === 'SOLO' ? 'Solo practice' : 'Head-to-head race'}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {new Intl.DateTimeFormat(undefined, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(new Date(race.startedAt))}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-xl text-left">
          <caption className="mb-2 text-left text-lg font-semibold text-slate-900">Results</caption>
          <thead className="border-b border-slate-300 text-sm text-slate-600">
            <tr>
              <th className="py-2 pr-4">Place</th>
              <th className="py-2 pr-4">Player</th>
              <th className="py-2 pr-4">Result</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2 pr-4 text-right">WPM</th>
              <th className="py-2 pr-4 text-right">Accuracy</th>
              <th className="py-2 text-right">Time</th>
            </tr>
          </thead>
          <tbody>
            {participants.map((participant) => (
              <tr
                key={`${race.id}-${participant.displayName}`}
                className="border-b border-slate-200"
              >
                <td className="py-2 pr-4">{participant.place ?? '—'}</td>
                <th scope="row" className="py-2 pr-4 font-medium">
                  {participant.displayName}
                  {participant.isGuest && ' (Guest)'}
                </th>
                <td className="py-2 pr-4">
                  {participant.result ? RESULT_LABEL[participant.result] : '—'}
                </td>
                <td className="py-2 pr-4">{STATUS_LABEL[participant.status]}</td>
                <td className="py-2 pr-4 text-right tabular-nums">{formatWpm(participant.wpm)}</td>
                <td className="py-2 pr-4 text-right tabular-nums">
                  {formatAccuracy(participant.accuracy)}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {formatDuration(participant.durationMs)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <RaceWpmChart
        series={participants.map((participant) => ({
          name: participant.displayName,
          samples: participant.wpmSamples,
        }))}
      />

      <div className="rounded-lg border border-slate-200 p-5">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Passage</h2>
        <p className="whitespace-pre-wrap leading-relaxed text-slate-700">{race.passage.text}</p>
        <p className="mt-3 text-sm text-slate-500">Source: {race.passage.source}</p>
      </div>
    </section>
  );
}
