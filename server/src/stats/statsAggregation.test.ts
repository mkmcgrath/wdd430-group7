import { STATS_TREND_MAX_POINTS, statsDtoSchema } from '@keyclashr/shared';
import { describe, expect, it } from 'vitest';
import {
  STATS_RECENT_RACES,
  buildStats,
  mean,
  raceModeFor,
  rangeStart,
  rollingAverages,
  toHistoryItem,
  type HistoryRow,
  type RecentRace,
  type StatsInput,
} from './statsAggregation.js';

const NOW = Date.UTC(2026, 11, 12, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

/** `count` races, newest first, one a minute apart, with WPM 1, 2, …, count from oldest to newest. */
function recentRaces(count: number): RecentRace[] {
  return Array.from({ length: count }, (_, i): RecentRace => {
    const age = i; // 0 = newest
    return {
      raceId: `00000000-0000-4000-8000-${String(age).padStart(12, '0')}`,
      wpm: count - age,
      accuracy: 0.9,
      race: { startedAt: new Date(NOW - age * 60_000), mode: age % 2 === 0 ? 'SOLO' : 'DUEL' },
    };
  });
}

function input(overrides: Partial<StatsInput> = {}): StatsInput {
  return {
    range: '30d',
    mode: 'all',
    totalRaces: 0,
    bestWpm: null,
    avgAccuracy: null,
    outcomes: {},
    recent: [],
    ...overrides,
  };
}

describe('rangeStart', () => {
  it('goes back 7 or 30 days from now, and is open-ended for all', () => {
    expect(rangeStart('7d', NOW)).toEqual(new Date(NOW - 7 * DAY));
    expect(rangeStart('30d', NOW)).toEqual(new Date(NOW - 30 * DAY));
    expect(rangeStart('all', NOW)).toBeNull();
  });
});

describe('raceModeFor', () => {
  it('maps the query mode to Race.mode', () => {
    expect(raceModeFor('solo')).toBe('SOLO');
    expect(raceModeFor('duel')).toBe('DUEL');
    expect(raceModeFor('all')).toBeNull();
  });
});

describe('mean', () => {
  it('averages values and is null when there are none', () => {
    expect(mean([40, 50, 60])).toBe(50);
    expect(mean([])).toBeNull();
  });
});

describe('rollingAverages', () => {
  it('averages up to the last 5 values at each point (FR-STATS-2)', () => {
    expect(rollingAverages([10, 20, 30, 40, 50, 60, 70])).toEqual([10, 15, 20, 25, 30, 40, 50]);
  });

  it('takes a custom window and handles no values', () => {
    expect(rollingAverages([10, 20, 30], 2)).toEqual([10, 15, 25]);
    expect(rollingAverages([])).toEqual([]);
  });
});

describe('buildStats', () => {
  it('returns zeros and nulls when there are no races (FR-STATS-8)', () => {
    const stats = buildStats(input({ range: '7d', mode: 'duel' }));

    expect(stats).toEqual({
      range: '7d',
      mode: 'duel',
      summary: {
        totalRaces: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        bestWpm: null,
        avgWpmLast10: null,
        avgAccuracy: null,
      },
      trend: [],
    });
  });

  it('fills the summary from the totals, outcomes and last 10 races (FR-STATS-1)', () => {
    const stats = buildStats(
      input({
        totalRaces: 12,
        bestWpm: 88.5,
        avgAccuracy: 0.95,
        outcomes: { WIN: 4, LOSS: 3 },
        recent: recentRaces(12),
      }),
    );

    expect(stats.summary).toEqual({
      totalRaces: 12,
      wins: 4,
      losses: 3,
      draws: 0,
      bestWpm: 88.5,
      // Newest 10 of WPM 1..12 are 3..12.
      avgWpmLast10: 7.5,
      avgAccuracy: 0.95,
    });
  });

  it('lists the trend oldest to newest with a rolling 5-race average (FR-STATS-2, FR-STATS-3)', () => {
    const recent = recentRaces(6);
    const stats = buildStats(input({ totalRaces: 6, recent }));

    expect(stats.trend.map((p) => p.wpm)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(stats.trend.map((p) => p.rollingAvgWpm)).toEqual([1, 1.5, 2, 2.5, 3, 4]);
    expect(stats.trend.at(-1)).toEqual({
      raceId: recent[0]?.raceId,
      startedAt: new Date(NOW).toISOString(),
      wpm: 6,
      accuracy: 0.9,
      mode: 'SOLO',
      rollingAvgWpm: 4,
    });
    expect(statsDtoSchema.parse(stats)).toEqual(stats);
  });

  it('caps the trend at 200 points and seeds the first point with the races before it', () => {
    const stats = buildStats(
      input({ range: 'all', totalRaces: 500, recent: recentRaces(STATS_RECENT_RACES) }),
    );

    expect(stats.trend).toHaveLength(STATS_TREND_MAX_POINTS);
    // The window is WPM 1..204, so the first point shown is WPM 5 averaged with 1..4.
    expect(stats.trend[0]).toMatchObject({ wpm: 5, rollingAvgWpm: 3 });
    expect(stats.trend.at(-1)).toMatchObject({ wpm: 204, rollingAvgWpm: 202 });
  });
});

describe('toHistoryItem', () => {
  const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const THEM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const RACE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const startedAt = new Date(NOW);

  function row(overrides: Partial<HistoryRow> = {}): HistoryRow {
    return {
      id: ME,
      raceId: RACE_ID,
      wpm: 72,
      accuracy: 0.97,
      result: 'WIN',
      status: 'FINISHED',
      race: {
        mode: 'DUEL',
        startedAt,
        participants: [
          { id: THEM, displayName: 'Rival' },
          { id: ME, displayName: 'me' },
        ],
      },
      ...overrides,
    };
  }

  it('names the other duel participant as the opponent (FR-STATS-6)', () => {
    expect(toHistoryItem(row())).toEqual({
      raceId: RACE_ID,
      mode: 'DUEL',
      startedAt: startedAt.toISOString(),
      opponentName: 'Rival',
      wpm: 72,
      accuracy: 0.97,
      result: 'WIN',
      status: 'FINISHED',
    });
  });

  it('has no opponent for solo practice', () => {
    const item = toHistoryItem(
      row({
        result: null,
        race: { mode: 'SOLO', startedAt, participants: [{ id: ME, displayName: 'me' }] },
      }),
    );

    expect(item).toMatchObject({ mode: 'SOLO', opponentName: null, result: null });
  });
});
