import { lazy, Suspense } from 'react';
import { ChartWithTable, Skeleton, type ChartColumn } from '../../../components/ui';
import { formatSeconds, summarizeWpm, toWpmRows, type WpmRow, type WpmSeries } from './wpmData';

// Recharts is only ever imported from this lazy chunk (§15.5, NFR-PERF-3).
const WpmLineChart = lazy(() => import('./WpmLineChart'));

/** Fixed height so the page doesn't shift when the chart chunk arrives (NFR-PERF-2). */
export const WPM_CHART_HEIGHT = 256;

export type RaceWpmChartProps = {
  /** One entry per player, in the order their lines and table columns should appear. */
  series: readonly WpmSeries[];
  caption?: string;
};

const wpmCell = (value: number | null | undefined): string =>
  value === null || value === undefined ? '—' : String(Math.round(value));

function columnsFor(
  series: readonly WpmSeries[],
): readonly [ChartColumn<WpmRow>, ...ChartColumn<WpmRow>[]] {
  return [
    { header: 'Time', cell: (row) => formatSeconds(row.t), numeric: true },
    ...series.map(({ name }, index): ChartColumn<WpmRow> => ({
      header: `${name} WPM`,
      cell: (row) => wpmCell(row.wpm[index]),
      numeric: true,
    })),
  ];
}

/**
 * WPM over time, one line per player (§15.5), for the duel results (FR-RES-2), practice
 * results (FR-SOLO-4) and the saved race page (FR-SAVED-1).
 */
export function RaceWpmChart({ series, caption = 'WPM over time' }: RaceWpmChartProps) {
  return (
    <ChartWithTable
      caption={caption}
      summary={summarizeWpm(series)}
      data={toWpmRows(series)}
      columns={columnsFor(series)}
      rowKey={(row) => String(row.t)}
      height={WPM_CHART_HEIGHT}
      emptyMessage="No WPM samples were recorded for this race."
      renderChart={(rows) => (
        <Suspense fallback={<Skeleton className="h-full w-full" />}>
          <WpmLineChart rows={rows} series={series} height={WPM_CHART_HEIGHT} />
        </Suspense>
      )}
    />
  );
}
