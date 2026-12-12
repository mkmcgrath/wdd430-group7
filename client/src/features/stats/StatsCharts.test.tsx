import type { StatsDTO } from '@keyclashr/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AccuracyChart, OutcomeChart, WpmTrendChart } from './StatsCharts';

const STATS: StatsDTO = {
  range: '30d',
  mode: 'all',
  summary: {
    totalRaces: 3,
    wins: 2,
    losses: 1,
    draws: 0,
    bestWpm: 70,
    avgWpmLast10: 60,
    avgAccuracy: 0.95,
  },
  trend: [
    {
      raceId: '11111111-1111-4111-8111-111111111111',
      startedAt: '2026-12-09T18:00:00.000Z',
      wpm: 50,
      accuracy: 0.93,
      mode: 'DUEL',
      rollingAvgWpm: 50,
    },
    {
      raceId: '22222222-2222-4222-8222-222222222222',
      startedAt: '2026-12-10T18:00:00.000Z',
      wpm: 60,
      accuracy: 0.95,
      mode: 'SOLO',
      rollingAvgWpm: 55,
    },
    {
      raceId: '33333333-3333-4333-8333-333333333333',
      startedAt: '2026-12-11T18:00:00.000Z',
      wpm: 70,
      accuracy: 0.97,
      mode: 'DUEL',
      rollingAvgWpm: 60,
    },
  ],
};

// The test setup stubs the Recharts drawings for every other test; this file checks the real ones.
vi.unmock('./StatsChartsImpl');

// Load the Recharts chunk up front: transforming it can take over a second on a busy run.
beforeAll(async () => {
  await import('./StatsChartsImpl');
});

const LOAD = { timeout: 5000 };

describe('WpmTrendChart (FR-STATS-2)', () => {
  it('draws WPM and the rolling average as a solid and a dashed line', async () => {
    const { container } = render(<WpmTrendChart stats={STATS} />);

    expect(screen.getByRole('figure', { name: 'WPM per race' })).toBeDefined();
    expect(
      screen.getByText(
        'Your WPM increased from 50 to 70 over 3 races. Your 5-race average is now 60 WPM.',
      ),
    ).toBeDefined();

    await waitFor(() => {
      expect(container.querySelectorAll('.recharts-line-curve')).toHaveLength(2);
    }, LOAD);
    const [wpm, rolling] = container.querySelectorAll('.recharts-line-curve');
    expect(wpm?.getAttribute('stroke-dasharray')).toBeNull();
    expect(rolling?.getAttribute('stroke-dasharray')).toBe('6 4');
  });

  it('has a table with the date, WPM and rolling average per race', () => {
    render(<WpmTrendChart stats={STATS} />);

    fireEvent.click(screen.getByRole('button', { name: 'View as table' }));

    const table = screen.getByRole('table', { name: 'WPM per race' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Date', 'WPM', '5-race average']);
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(
      within(table)
        .getAllByRole('cell')
        .map((td) => td.textContent),
    ).toEqual(['50', '50', '60', '55', '70', '60']);
  });
});

describe('AccuracyChart (FR-STATS-3)', () => {
  it('draws one accuracy line and tables it as percentages', async () => {
    const { container } = render(<AccuracyChart stats={STATS} />);

    await waitFor(() => {
      expect(container.querySelectorAll('.recharts-line-curve')).toHaveLength(1);
    }, LOAD);

    fireEvent.click(screen.getByRole('button', { name: 'View as table' }));
    const table = screen.getByRole('table', { name: 'Accuracy per race' });
    expect(
      within(table)
        .getAllByRole('cell')
        .map((td) => td.textContent),
    ).toEqual(['93.0%', '95.0%', '97.0%']);
  });
});

describe('OutcomeChart (FR-STATS-4)', () => {
  it('draws a bar per outcome and tables the counts', async () => {
    const { container } = render(<OutcomeChart stats={STATS} />);

    expect(screen.getByText('You won 2, lost 1 and drew 0 of 3 duels.')).toBeDefined();
    await waitFor(() => {
      // Zero-count bars have no height and aren't drawn.
      expect(container.querySelectorAll('.recharts-bar-rectangle path')).toHaveLength(2);
    }, LOAD);

    fireEvent.click(screen.getByRole('button', { name: 'View as table' }));
    const table = screen.getByRole('table', { name: 'Duel outcomes' });
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((th) => th.textContent),
    ).toEqual(['Wins', 'Losses', 'Draws']);
    expect(
      within(table)
        .getAllByRole('cell')
        .map((td) => td.textContent),
    ).toEqual(['2', '1', '0']);
  });

  it('says there were no duels instead of drawing an empty chart', () => {
    render(
      <OutcomeChart stats={{ ...STATS, summary: { ...STATS.summary, wins: 0, losses: 0 } }} />,
    );

    expect(screen.getByText('No duels in this range.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'View as table' })).toBeNull();
  });
});
