import { HISTORY_PAGE_SIZE, type RaceHistoryItemDTO, type StatsMode } from '@keyclashr/shared';
import { Link } from 'react-router';
import { Button, ErrorState, Skeleton } from '../../components/ui';
import { formatAccuracy, formatWpm } from '../../lib/format';
import { RACE_MODE_LABELS, formatDateTime, plural, resultLabel } from './statsData';
import { useMyRaces } from './useStats';

export type HistoryTableProps = {
  mode: StatsMode;
  page: number;
  onPageChange: (page: number) => void;
};

const TH = 'py-2 pr-6 font-medium';
const NUM = 'py-2 pr-6 text-right tabular-nums';

function HistoryRow({ race }: { race: RaceHistoryItemDTO }) {
  return (
    <tr className="border-b border-slate-200">
      <th scope="row" className="py-2 pr-6 font-normal">
        <Link to={`/races/${race.raceId}`} className="text-blue-700 underline hover:text-blue-800">
          {formatDateTime(race.startedAt)}
        </Link>
      </th>
      <td className="py-2 pr-6">{RACE_MODE_LABELS[race.mode]}</td>
      <td className="py-2 pr-6">{race.opponentName ?? '—'}</td>
      <td className={NUM}>{formatWpm(race.wpm)}</td>
      <td className={NUM}>{formatAccuracy(race.accuracy)}</td>
      <td className="py-2">{resultLabel(race)}</td>
    </tr>
  );
}

/** FR-STATS-6: the user's races, newest first, 20 a page, each linking to `/races/:id`. */
export function HistoryTable({ mode, page, onPageChange }: HistoryTableProps) {
  const query = useMyRaces({ page, pageSize: HISTORY_PAGE_SIZE, mode });

  if (query.isPending) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">Loading race history</span>
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <ErrorState
        headingLevel="h3"
        title="Couldn't load your race history"
        message={query.error.message}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const { items, totalItems, totalPages } = query.data;

  if (totalItems === 0) {
    return <p className="text-slate-600">No races saved yet.</p>;
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-slate-600">There are no races on this page.</p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            onPageChange(1);
          }}
        >
          Go to the first page
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Scrolls sideways on narrow screens; focusable so keyboard users can scroll it too. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Race history table">
        <table className="w-full min-w-xl text-left" aria-busy={query.isPlaceholderData}>
          <caption className="sr-only">
            {`Race history, page ${String(page)} of ${String(totalPages)}, ${plural(totalItems, 'race')} in all`}
          </caption>
          <thead className="border-b border-slate-300 text-sm text-slate-600">
            <tr>
              <th scope="col" className={TH}>
                Date
              </th>
              <th scope="col" className={TH}>
                Mode
              </th>
              <th scope="col" className={TH}>
                Opponent
              </th>
              <th scope="col" className={`${TH} text-right`}>
                WPM
              </th>
              <th scope="col" className={`${TH} text-right`}>
                Accuracy
              </th>
              <th scope="col" className="py-2 font-medium">
                Result
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((race) => (
              <HistoryRow key={race.raceId} race={race} />
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <nav aria-label="Race history pages" className="flex items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => {
              onPageChange(page - 1);
            }}
          >
            Previous
          </Button>
          <span className="text-sm text-slate-700 tabular-nums">
            {`Page ${String(page)} of ${String(totalPages)}`}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= totalPages || query.isPlaceholderData}
            onClick={() => {
              onPageChange(page + 1);
            }}
          >
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}
