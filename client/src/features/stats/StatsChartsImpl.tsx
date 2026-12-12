import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Rectangle,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
} from 'recharts';
import { formatAccuracy, formatWpm } from '../../lib/format';
import {
  OUTCOME_COLORS,
  TREND_STYLES,
  formatDateTime,
  formatShortDate,
  type OutcomeRow,
  type TrendRow,
} from './statsData';

/*
 * The Recharts drawings for the Stats page (§15.5). Only `StatsCharts.tsx` loads this file,
 * through `React.lazy`, so Recharts stays out of the main bundle (NFR-PERF-3).
 *
 * `ChartWithTable` hides these from assistive tech and offers the summary and table instead,
 * so the keyboard layer is off. No animation: honours prefers-reduced-motion (NFR-A11Y-8).
 */

type ChartProps<T> = { rows: readonly T[]; height: number };

const AXIS = '#475569';
const GRID = '#e2e8f0';
const MARGIN = { top: 8, right: 16, bottom: 8, left: 0 };
/** Room above the tallest bar for its value label. */
const BAR_MARGIN = { ...MARGIN, top: 24 };

/** 0.925 → "92.5%", 0.95 → "95%". */
const percentTick = (value: unknown): string => `${String(Number((num(value) * 100).toFixed(1)))}%`;

const num = (value: unknown): number => (typeof value === 'number' ? value : 0);

/** x is the race's position, so several races on one day stay separate points. */
function dateAxis(rows: readonly TrendRow[]) {
  const label = (index: unknown): string => {
    const row = rows[num(index)];
    return row ? formatShortDate(row.startedAt) : '';
  };
  return {
    axis: <XAxis dataKey="index" stroke={AXIS} tickFormatter={label} minTickGap={24} />,
    tooltipLabel: (index: unknown): string => {
      const row = rows[num(index)];
      return row ? formatDateTime(row.startedAt) : '';
    },
  };
}

export function WpmTrendLines({ rows, height }: ChartProps<TrendRow>) {
  const { axis, tooltipLabel } = dateAxis(rows);
  return (
    <LineChart
      responsive
      data={[...rows]}
      accessibilityLayer={false}
      margin={MARGIN}
      style={{ width: '100%', height }}
    >
      <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
      {axis}
      <YAxis
        allowDecimals={false}
        tickFormatter={(v) => formatWpm(num(v))}
        width={40}
        stroke={AXIS}
        label={{ value: 'WPM', angle: -90, position: 'insideLeft', fill: AXIS }}
      />
      <Tooltip labelFormatter={tooltipLabel} formatter={(v) => `${formatWpm(num(v))} WPM`} />
      <Legend iconType="plainline" itemSorter={null} />
      <Line
        name="WPM"
        dataKey="wpm"
        stroke={TREND_STYLES.wpm.stroke}
        strokeWidth={2}
        dot={{ r: 3 }}
        isAnimationActive={false}
      />
      <Line
        name="5-race average"
        dataKey="rollingAvgWpm"
        stroke={TREND_STYLES.rolling.stroke}
        strokeDasharray={TREND_STYLES.rolling.strokeDasharray}
        strokeWidth={2}
        dot={false}
        isAnimationActive={false}
      />
    </LineChart>
  );
}

export function AccuracyLine({ rows, height }: ChartProps<TrendRow>) {
  const { axis, tooltipLabel } = dateAxis(rows);
  return (
    <LineChart
      responsive
      data={[...rows]}
      accessibilityLayer={false}
      margin={MARGIN}
      style={{ width: '100%', height }}
    >
      <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
      {axis}
      <YAxis
        domain={[(min: number) => Math.max(0, Math.floor(min * 10) / 10), 1]}
        tickFormatter={percentTick}
        width={56}
        stroke={AXIS}
      />
      <Tooltip labelFormatter={tooltipLabel} formatter={(v) => formatAccuracy(num(v))} />
      <Line
        name="Accuracy"
        dataKey="accuracy"
        stroke={TREND_STYLES.accuracy.stroke}
        strokeWidth={2}
        dot={{ r: 3 }}
        isAnimationActive={false}
      />
    </LineChart>
  );
}

export function OutcomeBars({ rows, height }: ChartProps<OutcomeRow>) {
  return (
    <BarChart
      responsive
      data={[...rows]}
      accessibilityLayer={false}
      margin={BAR_MARGIN}
      style={{ width: '100%', height }}
    >
      <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
      <XAxis dataKey="label" stroke={AXIS} />
      <YAxis allowDecimals={false} width={40} stroke={AXIS} />
      <Tooltip cursor={{ fill: '#f1f5f9' }} />
      <Bar
        shape={(props: BarShapeProps) => {
          const result = rows[props.index]?.result;
          return <Rectangle {...props} fill={result ? OUTCOME_COLORS[result] : AXIS} />;
        }}
        name="Duels"
        dataKey="count"
        isAnimationActive={false}
        label={{ position: 'top', fill: AXIS }}
      />
    </BarChart>
  );
}
