import type {
  RaceHistoryItemDTO,
  RaceResult,
  StatsDTO,
  StatsMode,
  StatsRange,
  StatsTrendPoint,
} from '@keyclashr/shared';
import { formatAccuracy, formatWpm } from '../../lib/format';

export const RANGE_LABELS: Readonly<Record<StatsRange, string>> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  all: 'All time',
};

export const MODE_LABELS: Readonly<Record<StatsMode, string>> = {
  all: 'All races',
  solo: 'Solo practice',
  duel: 'Duels',
};

export const RACE_MODE_LABELS = { SOLO: 'Solo', DUEL: 'Duel' } as const;

const RESULT_LABELS: Readonly<Record<RaceResult, string>> = {
  WIN: 'Win',
  LOSS: 'Loss',
  DRAW: 'Draw',
};

const STATUS_NOTES: Readonly<Record<RaceHistoryItemDTO['status'], string>> = {
  FINISHED: '',
  DNF: ' (did not finish)',
  FORFEIT: ' (forfeit)',
};

/**
 * Line styles for the WPM trend (§15.5): colour **and** dash differ, both well over 3:1 on white
 * (blue-700 ≈ 6.7:1, orange-700 ≈ 5.2:1).
 */
export const TREND_STYLES = {
  wpm: { stroke: '#1d4ed8', strokeDasharray: undefined },
  rolling: { stroke: '#c2410c', strokeDasharray: '6 4' },
  accuracy: { stroke: '#047857', strokeDasharray: undefined },
} as const;

/** Bar colours for the outcome chart. The axis labels carry the meaning, not the colour. */
export const OUTCOME_COLORS: Readonly<Record<RaceResult, string>> = {
  WIN: '#15803d',
  LOSS: '#b91c1c',
  DRAW: '#475569',
};

const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** "Dec 11": axis ticks. */
export const formatShortDate = (iso: string): string => shortDate.format(new Date(iso));

/** "Dec 11, 2026, 2:05 PM": tables. */
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));

/** "1 race", "3 races". */
export const plural = (count: number, word: string): string =>
  `${String(count)} ${word}${count === 1 ? '' : 's'}`;

/** A trend point plus its position, so races on the same day stay separate on the x axis. */
export type TrendRow = StatsTrendPoint & { index: number };

export const toTrendRows = (trend: StatsDTO['trend']): TrendRow[] =>
  trend.map((point, index) => ({ ...point, index }));

type Change = { from: string; to: string; changed: 'increased' | 'decreased' | 'same' };

function change(first: string, last: string, firstValue: number, lastValue: number): Change {
  if (first === last) return { from: first, to: last, changed: 'same' };
  return { from: first, to: last, changed: lastValue > firstValue ? 'increased' : 'decreased' };
}

function describeChange(subject: string, { from, to, changed }: Change, races: number): string {
  const over = `over ${plural(races, 'race')}`;
  return changed === 'same'
    ? `${subject} stayed at ${from} ${over}.`
    : `${subject} ${changed} from ${from} to ${to} ${over}.`;
}

/** FR-STATS-7 text summary for the WPM trend, e.g. "Your WPM increased from 42 to 55 over 12 races." */
export function summarizeWpmTrend(trend: StatsDTO['trend']): string {
  const first = trend[0];
  const last = trend.at(-1);
  if (!first || !last) return 'No races in this range.';
  if (trend.length === 1) return `You have 1 race in this range, at ${formatWpm(last.wpm)} WPM.`;

  const wpm = change(formatWpm(first.wpm), formatWpm(last.wpm), first.wpm, last.wpm);
  return `${describeChange('Your WPM', wpm, trend.length)} Your 5-race average is now ${formatWpm(last.rollingAvgWpm)} WPM.`;
}

/** FR-STATS-7 text summary for the accuracy chart. */
export function summarizeAccuracy(trend: StatsDTO['trend']): string {
  const first = trend[0];
  const last = trend.at(-1);
  if (!first || !last) return 'No races in this range.';
  if (trend.length === 1)
    return `Your accuracy was ${formatAccuracy(last.accuracy)} in your only race in this range.`;

  const values = trend.map((point) => point.accuracy);
  const accuracy = change(
    formatAccuracy(first.accuracy),
    formatAccuracy(last.accuracy),
    first.accuracy,
    last.accuracy,
  );
  return `${describeChange('Your accuracy', accuracy, trend.length)} Lowest ${formatAccuracy(Math.min(...values))}, highest ${formatAccuracy(Math.max(...values))}.`;
}

export type OutcomeRow = { result: RaceResult; label: string; count: number };

/** Rows for the duel outcome chart (FR-STATS-4); none when there were no duels. */
export function toOutcomeRows({ wins, losses, draws }: StatsDTO['summary']): OutcomeRow[] {
  if (wins + losses + draws === 0) return [];
  return [
    { result: 'WIN', label: 'Wins', count: wins },
    { result: 'LOSS', label: 'Losses', count: losses },
    { result: 'DRAW', label: 'Draws', count: draws },
  ];
}

/** FR-STATS-7 text summary for the duel outcomes. */
export function summarizeOutcomes({ wins, losses, draws }: StatsDTO['summary']): string {
  const duels = wins + losses + draws;
  if (duels === 0) return 'No duels in this range.';
  return `You won ${String(wins)}, lost ${String(losses)} and drew ${String(draws)} of ${plural(duels, 'duel')}.`;
}

/** History "Result" cell: "Win", "Loss (forfeit)", or "—" for solo practice. */
export function resultLabel({
  result,
  status,
}: Pick<RaceHistoryItemDTO, 'result' | 'status'>): string {
  return result ? `${RESULT_LABELS[result]}${STATUS_NOTES[status]}` : '—';
}
