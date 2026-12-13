import { useId, useState, type ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { Button } from './Button';
import { Skeleton } from './Skeleton';
import { useInViewport } from './useInViewport';

export type ChartColumn<T> = {
  header: string;
  cell: (row: T) => ReactNode;
  /** Right-aligns the column and uses tabular figures. */
  numeric?: boolean;
};

export type ChartWithTableProps<T> = {
  /** Shown in the `<figcaption>` and used as the table's caption. */
  caption: string;
  /** One or two sentences that say what the chart shows (FR-STATS-7). */
  summary: string;
  data: readonly T[];
  /** The first column labels each row (`<th scope="row">`). */
  columns: readonly [ChartColumn<T>, ...ChartColumn<T>[]];
  rowKey: (row: T) => string;
  /**
   * Draws the chart from the same rows as the table. Pass a lazy-loaded Recharts component
   * so Recharts stays out of the main bundle (§15.5); this file never imports it.
   */
  renderChart: (data: readonly T[]) => ReactNode;
  /** Fixed chart height in px, reserved before the chart loads (NFR-PERF-2). */
  height: number;
  /** Shown instead of the chart, summary and toggle when `data` is empty. */
  emptyMessage: string;
  className?: string;
};

/**
 * A chart with a text summary and a "View as table" toggle, all from one `T[]`
 * (§15.4, FR-RES-2, FR-STATS-7, NFR-A11Y-10). Screen readers get the summary and the
 * table; the drawn chart is hidden from them because it repeats the same data.
 */
export function ChartWithTable<T>({
  caption,
  summary,
  data,
  columns,
  rowKey,
  renderChart,
  height,
  emptyMessage,
  className,
}: ChartWithTableProps<T>) {
  const [showTable, setShowTable] = useState(false);
  const viewId = useId();
  const captionId = useId();

  return (
    <figure
      aria-labelledby={captionId}
      className={cx('flex flex-col gap-3 rounded-lg border border-slate-200 p-4', className)}
    >
      <figcaption id={captionId} className="text-lg font-semibold text-slate-900">
        {caption}
      </figcaption>
      {data.length === 0 ? (
        <p className="text-slate-600">{emptyMessage}</p>
      ) : (
        <>
          <p className="text-sm text-slate-700">{summary}</p>
          <div>
            <Button
              variant="secondary"
              size="sm"
              aria-controls={viewId}
              onClick={() => {
                setShowTable((shown) => !shown);
              }}
            >
              {showTable ? 'View as chart' : 'View as table'}
            </Button>
          </div>
          <div id={viewId}>
            {showTable ? (
              <DataTable caption={caption} data={data} columns={columns} rowKey={rowKey} />
            ) : (
              <ChartArea height={height}>{() => renderChart(data)}</ChartArea>
            )}
          </div>
        </>
      )}
    </figure>
  );
}

/**
 * The fixed-height chart box (NFR-PERF-2). The chart is only drawn once part of the box is on
 * screen; until then a skeleton holds its place.
 */
function ChartArea({ height, children }: { height: number; children: () => ReactNode }) {
  const { ref, seen } = useInViewport<HTMLDivElement>();
  return (
    <div ref={ref} aria-hidden="true" data-testid="chart-area" style={{ height }}>
      {seen ? children() : <Skeleton className="h-full w-full" />}
    </div>
  );
}

type DataTableProps<T> = Pick<ChartWithTableProps<T>, 'caption' | 'data' | 'columns' | 'rowKey'>;

function DataTable<T>({ caption, data, columns, rowKey }: DataTableProps<T>) {
  const [first, ...rest] = columns;
  return (
    // Long races have hundreds of rows, so the table scrolls instead of growing the page.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollable region must be keyboard-reachable (WCAG 2.1.1)
    <div className="max-h-80 overflow-auto" tabIndex={0} role="region" aria-label={caption}>
      <table className="min-w-64 text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 border-b border-slate-300 bg-white text-slate-600">
          <tr>
            {columns.map((column) => (
              <th
                key={column.header}
                scope="col"
                className={cx('py-2 pr-8', column.numeric && 'text-right')}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={rowKey(row)} className="border-b border-slate-200">
              <th
                scope="row"
                className={cx(
                  'py-1.5 pr-8 font-medium text-slate-900',
                  first.numeric && 'text-right tabular-nums',
                )}
              >
                {first.cell(row)}
              </th>
              {rest.map((column) => (
                <td
                  key={column.header}
                  className={cx('py-1.5 pr-8', column.numeric && 'text-right tabular-nums')}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
