import type { StatsDTO } from '@keyclashr/shared';
import type { ReactNode } from 'react';
import { Skeleton, VisuallyHidden } from '../../components/ui';
import { formatAccuracy, formatWpm } from '../../lib/format';
import { plural } from './statsData';

/** "3 wins, 1 loss, 0 draws" */
const duelRecordText = (wins: number, losses: number, draws: number): string =>
  `${plural(wins, 'win')}, ${String(losses)} ${losses === 1 ? 'loss' : 'losses'}, ${plural(draws, 'draw')}`;

type CardItem = { label: string; value: ReactNode };

const orDash = <T,>(value: T | null, format: (v: T) => string): string =>
  value === null ? '—' : format(value);

function cardsFor({
  totalRaces,
  wins,
  losses,
  draws,
  bestWpm,
  avgWpmLast10,
  avgAccuracy,
}: StatsDTO['summary']): CardItem[] {
  return [
    { label: 'Total races', value: String(totalRaces) },
    {
      label: 'Duel record',
      value: (
        <>
          <span aria-hidden="true">{`${String(wins)}–${String(losses)}–${String(draws)}`}</span>
          <VisuallyHidden>{duelRecordText(wins, losses, draws)}</VisuallyHidden>
        </>
      ),
    },
    { label: 'Best WPM', value: orDash(bestWpm, formatWpm) },
    { label: 'Average WPM (last 10)', value: orDash(avgWpmLast10, formatWpm) },
    { label: 'Average accuracy', value: orDash(avgAccuracy, formatAccuracy) },
  ];
}

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5';
const CARD = 'flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-4 shadow-sm';

/** FR-STATS-1: the five summary numbers as a description list. */
export function SummaryCards({ summary }: { summary: StatsDTO['summary'] }) {
  return (
    <dl className={GRID}>
      {cardsFor(summary).map(({ label, value }) => (
        <div key={label} className={CARD}>
          <dt className="text-sm text-slate-600">{label}</dt>
          <dd className="text-2xl font-semibold tabular-nums text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Same footprint as `SummaryCards`, so nothing shifts when the numbers arrive. */
export function SummaryCardsSkeleton() {
  return (
    <div className={GRID}>
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className={CARD}>
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-8 w-16" />
        </div>
      ))}
    </div>
  );
}
