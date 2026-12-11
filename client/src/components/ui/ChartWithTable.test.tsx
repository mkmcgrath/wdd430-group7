import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChartWithTable, type ChartColumn } from './ChartWithTable';

type Point = { day: string; score: number };

const DATA: readonly Point[] = [
  { day: 'Mon', score: 40 },
  { day: 'Tue', score: 55 },
];

const COLUMNS: readonly [ChartColumn<Point>, ...ChartColumn<Point>[]] = [
  { header: 'Day', cell: (row) => row.day },
  { header: 'Score', cell: (row) => row.score, numeric: true },
];

function renderChart(overrides: Partial<Parameters<typeof ChartWithTable<Point>>[0]> = {}) {
  const drawChart = vi.fn((data: readonly Point[]) => (
    <p>{`chart of ${String(data.length)} points`}</p>
  ));
  render(
    <ChartWithTable
      caption="Scores"
      summary="Score rose from 40 to 55."
      data={DATA}
      columns={COLUMNS}
      rowKey={(row) => row.day}
      renderChart={drawChart}
      height={200}
      emptyMessage="No scores yet."
      {...overrides}
    />,
  );
  return { drawChart };
}

describe('ChartWithTable', () => {
  it('renders a figure with a caption, the summary and the chart drawn from the same data', () => {
    const { drawChart } = renderChart();

    const figure = screen.getByRole('figure', { name: 'Scores' });
    expect(within(figure).getByText('Score rose from 40 to 55.')).toBeDefined();
    expect(within(figure).getByText('chart of 2 points')).toBeDefined();
    expect(drawChart).toHaveBeenCalledWith(DATA);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('reserves the chart height and hides the drawing from assistive tech', () => {
    renderChart();
    const area = screen.getByTestId('chart-area');
    expect(area.style.height).toBe('200px');
    expect(area.getAttribute('aria-hidden')).toBe('true');
  });

  it('toggles between the chart and a table with a row header per data point', () => {
    renderChart();

    fireEvent.click(screen.getByRole('button', { name: 'View as table' }));

    const table = screen.getByRole('table', { name: 'Scores' });
    expect(screen.queryByText('chart of 2 points')).toBeNull();
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((th) => th.textContent);
    expect(headers).toEqual(['Day', 'Score']);
    expect(within(table).getByRole('rowheader', { name: 'Tue' })).toBeDefined();
    expect(within(table).getByRole('cell', { name: '55' }).className).toContain('text-right');
    // The table scrolls, so it must be reachable by keyboard.
    expect(screen.getByRole('region', { name: 'Scores' }).tabIndex).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'View as chart' }));
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('chart of 2 points')).toBeDefined();
  });

  it('points the toggle at the view it controls', () => {
    renderChart();
    const button = screen.getByRole('button', { name: 'View as table' });
    const controlled = button.getAttribute('aria-controls');
    expect(controlled).not.toBeNull();
    expect(document.getElementById(controlled ?? '')).toContain(screen.getByTestId('chart-area'));
  });

  it('shows the empty message instead of the chart, summary and toggle when there is no data', () => {
    const { drawChart } = renderChart({ data: [] });

    expect(screen.getByRole('figure', { name: 'Scores' })).toBeDefined();
    expect(screen.getByText('No scores yet.')).toBeDefined();
    expect(screen.queryByText('Score rose from 40 to 55.')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(drawChart).not.toHaveBeenCalled();
  });
});
