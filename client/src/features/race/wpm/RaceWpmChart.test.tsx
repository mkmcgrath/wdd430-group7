import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { RaceWpmChart, WPM_CHART_HEIGHT } from './RaceWpmChart';
import type { WpmSeries } from './wpmData';

const SERIES: readonly WpmSeries[] = [
  {
    name: 'Alice (you)',
    samples: [
      { t: 1, wpm: 40 },
      { t: 2, wpm: 61.4 },
    ],
  },
  {
    name: 'Bob',
    samples: [
      { t: 1, wpm: 30 },
      { t: 2, wpm: 33 },
      { t: 3, wpm: 35 },
    ],
  },
];

// The test setup stubs the Recharts drawing for every other test; this file checks the real one.
vi.unmock('./WpmLineChart');

// Load the Recharts chunk up front: transforming it can take over a second on a busy run.
beforeAll(async () => {
  await import('./WpmLineChart');
});

describe('RaceWpmChart', () => {
  it('lazy-loads the Recharts chart with one line per player, distinguished by dash pattern', async () => {
    const { container } = render(<RaceWpmChart series={SERIES} />);

    expect(screen.getByRole('figure', { name: 'WPM over time' })).toBeDefined();
    expect(screen.getByTestId('chart-area').style.height).toBe(`${String(WPM_CHART_HEIGHT)}px`);

    await waitFor(
      () => {
        expect(container.querySelectorAll('.recharts-line-curve')).toHaveLength(2);
      },
      { timeout: 5000 },
    );
    const dashes = [...container.querySelectorAll('.recharts-line-curve')].map((path) =>
      path.getAttribute('stroke-dasharray'),
    );
    expect(dashes[0]).toBeNull();
    expect(dashes[1]).toBe('6 4');
  });

  it('summarises each player in text', () => {
    render(<RaceWpmChart series={SERIES} />);
    expect(
      screen.getByText(
        'Alice (you) peaked at 61 WPM at 2 s and ended at 61 WPM. ' +
          'Bob peaked at 35 WPM at 3 s and ended at 35 WPM.',
      ),
    ).toBeDefined();
  });

  it('offers a table with a time column and one rounded WPM column per player', () => {
    render(<RaceWpmChart series={SERIES} caption="Race WPM" />);

    fireEvent.click(screen.getByRole('button', { name: 'View as table' }));

    const table = screen.getByRole('table', { name: 'Race WPM' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Time', 'Alice (you) WPM', 'Bob WPM']);
    const lastRow = within(table).getByRole('rowheader', { name: '3 s' }).closest('tr');
    expect(
      within(lastRow ?? table)
        .getAllByRole('cell')
        .map((td) => td.textContent),
    ).toEqual(['—', '35']);
    expect(within(table).getByRole('cell', { name: '61' })).toBeDefined();
  });

  it('shows an empty message when no samples were recorded', () => {
    render(<RaceWpmChart series={[{ name: 'You', samples: [] }]} />);
    expect(screen.getByText('No WPM samples were recorded for this race.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'View as table' })).toBeNull();
  });
});
