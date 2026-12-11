import type { WpmSample } from '@keyclashr/shared';

/** One line on the race WPM chart: a player and their samples (§15.5). */
export type WpmSeries = {
  name: string;
  samples: readonly WpmSample[];
};

/**
 * One row shared by the chart and its table: a point in time and each series' WPM then.
 * `wpm[i]` belongs to `series[i]`; `null` means that player has no sample at `t`.
 */
export type WpmRow = {
  t: number;
  wpm: readonly (number | null)[];
};

/**
 * Line styles in series order. Lines differ by colour **and** dash pattern (§15.5), and both
 * colours have well over 3:1 contrast on white (blue-700 ≈ 6.7:1, orange-700 ≈ 5.2:1).
 */
export const WPM_SERIES_STYLES = [
  { stroke: '#1d4ed8', strokeDasharray: undefined },
  { stroke: '#c2410c', strokeDasharray: '6 4' },
] as const satisfies readonly { stroke: string; strokeDasharray: string | undefined }[];

export const styleForSeries = (index: number) =>
  WPM_SERIES_STYLES[index % WPM_SERIES_STYLES.length] ?? WPM_SERIES_STYLES[0];

/** Seconds since the start, with at most one decimal ("12 s", "12.4 s"). */
export const formatSeconds = (t: number): string => `${String(Number(t.toFixed(1)))} s`;

/** Merges every series' samples into rows sorted by time, one row per distinct `t`. */
export function toWpmRows(series: readonly WpmSeries[]): WpmRow[] {
  const byTime = new Map<number, (number | null)[]>();
  series.forEach(({ samples }, index) => {
    for (const { t, wpm } of samples) {
      const values = byTime.get(t) ?? series.map(() => null);
      values[index] = wpm;
      byTime.set(t, values);
    }
  });
  return [...byTime.entries()].sort(([a], [b]) => a - b).map(([t, wpm]) => ({ t, wpm }));
}

/** A text alternative for the chart (FR-STATS-7): each player's peak and last WPM. */
export function summarizeWpm(series: readonly WpmSeries[]): string {
  return series.map(describeSeries).join(' ');
}

function describeSeries({ name, samples }: WpmSeries): string {
  const last = samples.at(-1);
  if (last === undefined) return `${name}: no WPM samples were recorded.`;
  const peak = samples.reduce((best, sample) => (sample.wpm > best.wpm ? sample : best));
  return (
    `${name} peaked at ${String(Math.round(peak.wpm))} WPM at ${formatSeconds(peak.t)} ` +
    `and ended at ${String(Math.round(last.wpm))} WPM.`
  );
}
