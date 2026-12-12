import type { StatsDTO } from '@keyclashr/shared';
import { lazy, Suspense, type ReactNode } from 'react';
import { ChartWithTable, Skeleton } from '../../components/ui';
import { formatAccuracy, formatWpm } from '../../lib/format';
import {
  formatDateTime,
  summarizeAccuracy,
  summarizeOutcomes,
  summarizeWpmTrend,
  toOutcomeRows,
  toTrendRows,
} from './statsData';

// Recharts is only ever imported from this lazy chunk (§15.5, NFR-PERF-3).
const charts = () => import('./StatsChartsImpl');
const WpmTrendLines = lazy(() => charts().then((m) => ({ default: m.WpmTrendLines })));
const AccuracyLine = lazy(() => charts().then((m) => ({ default: m.AccuracyLine })));
const OutcomeBars = lazy(() => charts().then((m) => ({ default: m.OutcomeBars })));

/** Fixed height so the page doesn't shift when the chart chunk arrives (NFR-PERF-2). */
export const STATS_CHART_HEIGHT = 240;

const lazyChart = (chart: ReactNode) => (
  <Suspense fallback={<Skeleton className="h-full w-full" />}>{chart}</Suspense>
);

type Props = { stats: StatsDTO; className?: string };

/** FR-STATS-2: WPM per race plus the rolling 5-race average. */
export function WpmTrendChart({ stats, className }: Props) {
  return (
    <ChartWithTable
      className={className}
      caption="WPM per race"
      summary={summarizeWpmTrend(stats.trend)}
      data={toTrendRows(stats.trend)}
      columns={[
        { header: 'Date', cell: (row) => formatDateTime(row.startedAt) },
        { header: 'WPM', cell: (row) => formatWpm(row.wpm), numeric: true },
        { header: '5-race average', cell: (row) => formatWpm(row.rollingAvgWpm), numeric: true },
      ]}
      rowKey={(row) => row.raceId}
      height={STATS_CHART_HEIGHT}
      emptyMessage="No races in this range."
      renderChart={(rows) => lazyChart(<WpmTrendLines rows={rows} height={STATS_CHART_HEIGHT} />)}
    />
  );
}

/** FR-STATS-3: accuracy per race. */
export function AccuracyChart({ stats, className }: Props) {
  return (
    <ChartWithTable
      className={className}
      caption="Accuracy per race"
      summary={summarizeAccuracy(stats.trend)}
      data={toTrendRows(stats.trend)}
      columns={[
        { header: 'Date', cell: (row) => formatDateTime(row.startedAt) },
        { header: 'Accuracy', cell: (row) => formatAccuracy(row.accuracy), numeric: true },
      ]}
      rowKey={(row) => row.raceId}
      height={STATS_CHART_HEIGHT}
      emptyMessage="No races in this range."
      renderChart={(rows) => lazyChart(<AccuracyLine rows={rows} height={STATS_CHART_HEIGHT} />)}
    />
  );
}

/** FR-STATS-4: duel wins, losses and draws. */
export function OutcomeChart({ stats, className }: Props) {
  return (
    <ChartWithTable
      className={className}
      caption="Duel outcomes"
      summary={summarizeOutcomes(stats.summary)}
      data={toOutcomeRows(stats.summary)}
      columns={[
        { header: 'Outcome', cell: (row) => row.label },
        { header: 'Duels', cell: (row) => String(row.count), numeric: true },
      ]}
      rowKey={(row) => row.result}
      height={STATS_CHART_HEIGHT}
      emptyMessage="No duels in this range."
      renderChart={(rows) => lazyChart(<OutcomeBars rows={rows} height={STATS_CHART_HEIGHT} />)}
    />
  );
}
