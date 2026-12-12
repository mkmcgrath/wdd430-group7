import type { StatsDTO, StatsTrendPoint } from '@keyclashr/shared';
import { describe, expect, it } from 'vitest';
import {
  plural,
  resultLabel,
  summarizeAccuracy,
  summarizeOutcomes,
  summarizeWpmTrend,
  toOutcomeRows,
  toTrendRows,
} from './statsData';

const point = (wpm: number, accuracy: number, rollingAvgWpm = wpm): StatsTrendPoint => ({
  raceId: '11111111-1111-4111-8111-111111111111',
  startedAt: '2026-12-10T18:00:00.000Z',
  wpm,
  accuracy,
  mode: 'SOLO',
  rollingAvgWpm,
});

const summary = (wins: number, losses: number, draws: number): StatsDTO['summary'] => ({
  totalRaces: wins + losses + draws,
  wins,
  losses,
  draws,
  bestWpm: null,
  avgWpmLast10: null,
  avgAccuracy: null,
});

describe('plural', () => {
  it('adds an s except for one', () => {
    expect(plural(1, 'race')).toBe('1 race');
    expect(plural(0, 'race')).toBe('0 races');
    expect(plural(12, 'duel')).toBe('12 duels');
  });
});

describe('summarizeWpmTrend (FR-STATS-7)', () => {
  it('says how WPM changed from the first to the last race, and the rolling average', () => {
    const trend = [point(42.4, 0.9), point(50, 0.9), point(55.2, 0.9, 51.3)];
    expect(summarizeWpmTrend(trend)).toBe(
      'Your WPM increased from 42 to 55 over 3 races. Your 5-race average is now 51 WPM.',
    );
  });

  it('handles a drop, no change, one race and none', () => {
    expect(summarizeWpmTrend([point(60, 1), point(50, 1)])).toMatch(
      /^Your WPM decreased from 60 to 50 over 2 races\./,
    );
    expect(summarizeWpmTrend([point(60.2, 1), point(59.8, 1)])).toMatch(
      /^Your WPM stayed at 60 over 2 races\./,
    );
    expect(summarizeWpmTrend([point(48.6, 1)])).toBe('You have 1 race in this range, at 49 WPM.');
    expect(summarizeWpmTrend([])).toBe('No races in this range.');
  });
});

describe('summarizeAccuracy (FR-STATS-7)', () => {
  it('says how accuracy changed, with the lowest and highest', () => {
    const trend = [point(50, 0.95), point(50, 0.912), point(50, 0.981)];
    expect(summarizeAccuracy(trend)).toBe(
      'Your accuracy increased from 95.0% to 98.1% over 3 races. Lowest 91.2%, highest 98.1%.',
    );
  });

  it('handles one race and none', () => {
    expect(summarizeAccuracy([point(50, 0.975)])).toBe(
      'Your accuracy was 97.5% in your only race in this range.',
    );
    expect(summarizeAccuracy([])).toBe('No races in this range.');
  });
});

describe('duel outcomes (FR-STATS-4)', () => {
  it('has a row per outcome, or none without duels', () => {
    expect(toOutcomeRows(summary(4, 3, 1))).toEqual([
      { result: 'WIN', label: 'Wins', count: 4 },
      { result: 'LOSS', label: 'Losses', count: 3 },
      { result: 'DRAW', label: 'Draws', count: 1 },
    ]);
    expect(toOutcomeRows(summary(0, 0, 0))).toEqual([]);
  });

  it('summarises the record', () => {
    expect(summarizeOutcomes(summary(4, 3, 1))).toBe('You won 4, lost 3 and drew 1 of 8 duels.');
    expect(summarizeOutcomes(summary(1, 0, 0))).toBe('You won 1, lost 0 and drew 0 of 1 duel.');
    expect(summarizeOutcomes(summary(0, 0, 0))).toBe('No duels in this range.');
  });
});

describe('toTrendRows', () => {
  it('numbers the points so same-day races stay separate', () => {
    const rows = toTrendRows([point(40, 1), point(50, 1)]);
    expect(rows.map((row) => [row.index, row.wpm])).toEqual([
      [0, 40],
      [1, 50],
    ]);
  });
});

describe('resultLabel (FR-STATS-6)', () => {
  it('shows the result, notes forfeits and DNFs, and dashes solo races', () => {
    expect(resultLabel({ result: 'WIN', status: 'FINISHED' })).toBe('Win');
    expect(resultLabel({ result: 'LOSS', status: 'FORFEIT' })).toBe('Loss (forfeit)');
    expect(resultLabel({ result: 'DRAW', status: 'DNF' })).toBe('Draw (did not finish)');
    expect(resultLabel({ result: null, status: 'FINISHED' })).toBe('—');
  });
});
