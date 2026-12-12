import {
  STATS_AVG_WPM_RECENT_RACES,
  STATS_ROLLING_AVG_WINDOW,
  STATS_TREND_MAX_POINTS,
  statsDtoSchema,
  type RaceHistoryItemDTO,
  type RaceMode,
  type RaceResult,
  type StatsDTO,
  type StatsMode,
  type StatsRange,
  type StatsTrendPoint,
} from '@keyclashr/shared';

const DAY_MS = 24 * 60 * 60 * 1000;

const RANGE_DAYS: Readonly<Record<Exclude<StatsRange, 'all'>, number>> = { '7d': 7, '30d': 30 };

const RACE_MODE: Readonly<Record<StatsMode, RaceMode | null>> = {
  all: null,
  solo: 'SOLO',
  duel: 'DUEL',
};

/** How many recent races `GET /me/stats` reads: the trend points plus the rolling window's lead-in. */
export const STATS_RECENT_RACES = STATS_TREND_MAX_POINTS + STATS_ROLLING_AVG_WINDOW - 1;

/** Earliest race start included in `range`, or `null` for `all` (FR-STATS-5). */
export function rangeStart(range: StatsRange, now: number): Date | null {
  return range === 'all' ? null : new Date(now - RANGE_DAYS[range] * DAY_MS);
}

/** The `Race.mode` a stats/history `mode` filter selects, or `null` for both. */
export function raceModeFor(mode: StatsMode): RaceMode | null {
  return RACE_MODE[mode];
}

export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Trailing mean at each index over up to `window` values ending there (FR-STATS-2).
 * The first few points average what is available, so the line starts with the first race.
 */
export function rollingAverages(
  values: readonly number[],
  window: number = STATS_ROLLING_AVG_WINDOW,
): number[] {
  return values.map(
    (_, index) => mean(values.slice(Math.max(0, index - window + 1), index + 1)) ?? 0,
  );
}

/** One of the user's races, as the stats queries read it. */
export type RecentRace = {
  raceId: string;
  wpm: number;
  accuracy: number;
  race: { startedAt: Date; mode: RaceMode };
};

export type StatsInput = {
  range: StatsRange;
  mode: StatsMode;
  totalRaces: number;
  bestWpm: number | null;
  avgAccuracy: number | null;
  outcomes: Partial<Record<RaceResult, number>>;
  /** Newest first, at most {@link STATS_RECENT_RACES}. */
  recent: readonly RecentRace[];
};

/**
 * Builds the `GET /me/stats` body (§13.3) from the aggregate counts and the user's recent races.
 * `trend` is oldest → newest, capped at {@link STATS_TREND_MAX_POINTS}; its rolling average also
 * uses the races just before the first point, so the line doesn't restart at the cap.
 */
export function buildStats(input: StatsInput): StatsDTO {
  const { range, mode, totalRaces, bestWpm, avgAccuracy, outcomes, recent } = input;

  const oldestFirst = recent.toReversed();
  const rolling = rollingAverages(oldestFirst.map((row) => row.wpm));
  const trend = oldestFirst.map((row, index): StatsTrendPoint => ({
    raceId: row.raceId,
    startedAt: row.race.startedAt.toISOString(),
    wpm: row.wpm,
    accuracy: row.accuracy,
    mode: row.race.mode,
    rollingAvgWpm: rolling[index] ?? row.wpm,
  }));

  return statsDtoSchema.parse({
    range,
    mode,
    summary: {
      totalRaces,
      wins: outcomes.WIN ?? 0,
      losses: outcomes.LOSS ?? 0,
      draws: outcomes.DRAW ?? 0,
      bestWpm,
      avgWpmLast10: mean(recent.slice(0, STATS_AVG_WPM_RECENT_RACES).map((row) => row.wpm)),
      avgAccuracy,
    },
    trend: trend.slice(-STATS_TREND_MAX_POINTS),
  });
}

/** One of the user's races with everyone who took part, as the history query reads it. */
export type HistoryRow = {
  id: string;
  raceId: string;
  wpm: number;
  accuracy: number;
  result: RaceResult | null;
  status: RaceHistoryItemDTO['status'];
  race: {
    mode: RaceMode;
    startedAt: Date;
    participants: readonly { id: string; displayName: string }[];
  };
};

/** History row → `RaceHistoryItemDTO`. The opponent is the duel's other participant (FR-STATS-6). */
export function toHistoryItem(row: HistoryRow): RaceHistoryItemDTO {
  const opponent =
    row.race.mode === 'DUEL' ? row.race.participants.find((p) => p.id !== row.id) : undefined;

  return {
    raceId: row.raceId,
    mode: row.race.mode,
    startedAt: row.race.startedAt.toISOString(),
    opponentName: opponent?.displayName ?? null,
    wpm: row.wpm,
    accuracy: row.accuracy,
    result: row.result,
    status: row.status,
  };
}
