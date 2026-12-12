import { CartesianGrid, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import { formatSeconds, styleForSeries, type WpmRow, type WpmSeries } from './wpmData';

export type WpmLineChartProps = {
  rows: readonly WpmRow[];
  series: readonly WpmSeries[];
  height: number;
};

const formatWpmTick = (value: unknown): string =>
  typeof value === 'number' ? String(Math.round(value)) : '';

/**
 * The Recharts drawing for the race WPM chart (§15.5). Only `RaceWpmChart` loads this file,
 * through `React.lazy`, so Recharts ends up in its own chunk (NFR-PERF-3).
 *
 * Not interactive for assistive tech: `ChartWithTable` hides it and offers the summary and
 * table instead, so the keyboard layer is off to keep it out of the tab order.
 */
export default function WpmLineChart({ rows, series, height }: WpmLineChartProps) {
  return (
    <LineChart
      responsive
      data={[...rows]}
      accessibilityLayer={false}
      margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
      style={{ width: '100%', height }}
    >
      <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
      <XAxis
        dataKey="t"
        type="number"
        domain={[0, 'dataMax']}
        tickFormatter={(t: number) => formatSeconds(t)}
        stroke="#475569"
      />
      <YAxis
        allowDecimals={false}
        tickFormatter={formatWpmTick}
        width={40}
        stroke="#475569"
        label={{ value: 'WPM', angle: -90, position: 'insideLeft', fill: '#475569' }}
      />
      <Tooltip
        labelFormatter={(t) => (typeof t === 'number' ? formatSeconds(t) : '')}
        formatter={(value) => `${formatWpmTick(value)} WPM`}
      />
      {/* Keep the series order (winner first), matching the table columns. */}
      <Legend iconType="plainline" itemSorter={null} />
      {series.map(({ name }, index) => {
        const { stroke, strokeDasharray } = styleForSeries(index);
        return (
          <Line
            key={`${String(index)}-${name}`}
            name={name}
            dataKey={(row: WpmRow) => row.wpm[index] ?? null}
            type="monotone"
            stroke={stroke}
            strokeWidth={2}
            strokeDasharray={strokeDasharray}
            dot={false}
            connectNulls
            // No animation: honours prefers-reduced-motion (NFR-A11Y-8) and avoids layout work.
            isAnimationActive={false}
          />
        );
      })}
    </LineChart>
  );
}
