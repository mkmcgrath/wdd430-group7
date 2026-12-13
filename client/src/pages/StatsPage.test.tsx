import type { Paginated, RaceHistoryItemDTO, StatsDTO } from '@keyclashr/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../app/queryClient';
import StatsPage from './StatsPage';

const STATS: StatsDTO = {
  range: '30d',
  mode: 'all',
  summary: {
    totalRaces: 3,
    wins: 1,
    losses: 1,
    draws: 0,
    bestWpm: 71.6,
    avgWpmLast10: 60.2,
    avgAccuracy: 0.9512,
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
      wpm: 59,
      accuracy: 0.95,
      mode: 'SOLO',
      rollingAvgWpm: 54.5,
    },
    {
      raceId: '33333333-3333-4333-8333-333333333333',
      startedAt: '2026-12-11T18:00:00.000Z',
      wpm: 71.6,
      accuracy: 0.97,
      mode: 'DUEL',
      rollingAvgWpm: 60.2,
    },
  ],
};

const EMPTY_STATS: StatsDTO = {
  ...STATS,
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
};

const item = (overrides: Partial<RaceHistoryItemDTO>): RaceHistoryItemDTO => ({
  raceId: '33333333-3333-4333-8333-333333333333',
  mode: 'DUEL',
  startedAt: '2026-12-11T18:00:00.000Z',
  opponentName: 'Bryson',
  wpm: 71.6,
  accuracy: 0.97,
  result: 'WIN',
  status: 'FINISHED',
  ...overrides,
});

const page = (
  items: RaceHistoryItemDTO[],
  pageNumber = 1,
  totalItems = items.length,
): Paginated<RaceHistoryItemDTO> => ({
  items,
  page: pageNumber,
  pageSize: 20,
  totalItems,
  totalPages: Math.ceil(totalItems / 20),
});

const HISTORY = page([
  item({}),
  item({
    raceId: '22222222-2222-4222-8222-222222222222',
    mode: 'SOLO',
    opponentName: null,
    wpm: 59,
    accuracy: 0.95,
    result: null,
  }),
  item({
    raceId: '11111111-1111-4111-8111-111111111111',
    wpm: 50,
    accuracy: 0.93,
    result: 'LOSS',
    status: 'FORFEIT',
  }),
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const fetchMock = vi.fn<typeof fetch>();
let statsBody: StatsDTO;
let historyBody: Paginated<RaceHistoryItemDTO>;

/** The requests the page made, as path + query, e.g. `/api/v1/me/stats?range=30d&mode=all`. */
const requested = (path: string): string[] =>
  fetchMock.mock.calls
    .map(([input]) => (typeof input === 'string' ? input : ''))
    .filter((url) => url.startsWith(`/api/v1${path}`));

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{`${pathname}${search}`}</output>;
}

function renderStats(path = '/stats') {
  // The app's client (30 s staleTime), so cached queries behave as in the app; no retries.
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({
    queries: { ...queryClient.getDefaultOptions().queries, retry: false },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/races/:id" element={<p>Saved race page</p>} />
        </Routes>
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const location = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  statsBody = STATS;
  historyBody = HISTORY;
  fetchMock.mockImplementation((input) => {
    const url = typeof input === 'string' ? input : '';
    return Promise.resolve(json(url.startsWith('/api/v1/me/stats') ? statsBody : historyBody));
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('StatsPage', () => {
  it('shows the summary cards (FR-STATS-1)', async () => {
    renderStats();

    await screen.findByText('Total races');
    const cards = screen
      .getAllByRole('term')
      .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    expect(cards).toEqual([
      ['Total races', '3'],
      ['Duel record', '1–1–01 win, 1 loss, 0 draws'],
      ['Best WPM', '72'],
      ['Average WPM (last 10)', '60'],
      ['Average accuracy', '95.1%'],
    ]);
    // Screen readers hear the words, not "1–1–0".
    expect(screen.getByText('1–1–0').getAttribute('aria-hidden')).toBe('true');
    expect(requested('/me/stats')).toEqual(['/api/v1/me/stats?range=30d&mode=all']);
  });

  it('shows the WPM, accuracy and outcome charts with text summaries (FR-STATS-2 to 4, 7)', async () => {
    renderStats();

    const wpm = await screen.findByRole('figure', { name: 'WPM per race' });
    expect(within(wpm).getByText(/^Your WPM increased from 50 to 72 over 3 races\./)).toBeDefined();
    expect(screen.getByRole('figure', { name: 'Accuracy per race' })).toBeDefined();
    const outcomes = screen.getByRole('figure', { name: 'Duel outcomes' });
    expect(within(outcomes).getByText('You won 1, lost 1 and drew 0 of 2 duels.')).toBeDefined();
  });

  it('lists race history newest first, each row linking to its saved race (FR-STATS-6)', async () => {
    renderStats();

    const table = await screen.findByRole('table', { name: /^Race history, page 1 of 1/ });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(
      rows.map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((td) => td.textContent),
      ),
    ).toEqual([
      ['Duel', 'Bryson', '72', '97.0%', 'Win'],
      ['Solo', '—', '59', '95.0%', '—'],
      ['Duel', 'Bryson', '50', '93.0%', 'Loss (forfeit)'],
    ]);

    const links = within(table).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/races/33333333-3333-4333-8333-333333333333',
      '/races/22222222-2222-4222-8222-222222222222',
      '/races/11111111-1111-4111-8111-111111111111',
    ]);
    fireEvent.click(links[0] ?? table);
    expect(await screen.findByText('Saved race page')).toBeDefined();
    expect(requested('/me/races')).toEqual(['/api/v1/me/races?page=1&pageSize=20&mode=all']);
  });

  it('puts filter changes in the URL and refetches (FR-STATS-5)', async () => {
    renderStats();
    await screen.findByRole('figure', { name: 'WPM per race' });

    fireEvent.change(screen.getByRole('combobox', { name: 'Range' }), {
      target: { value: '7d' },
    });
    await waitFor(() => {
      expect(location()).toBe('/stats?range=7d');
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Mode' }), {
      target: { value: 'duel' },
    });

    await waitFor(() => {
      expect(location()).toBe('/stats?range=7d&mode=duel');
    });
    await waitFor(() => {
      expect(requested('/me/stats')).toContain('/api/v1/me/stats?range=7d&mode=duel');
    });
    expect(requested('/me/races')).toContain('/api/v1/me/races?page=1&pageSize=20&mode=duel');
  });

  it('reads the filters from the URL and ignores invalid ones', async () => {
    renderStats('/stats?range=all&mode=bogus');

    await screen.findByRole('figure', { name: 'WPM per race' });
    expect(requested('/me/stats')).toEqual(['/api/v1/me/stats?range=all&mode=all']);
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Range' }).value).toBe('all');
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Mode' }).value).toBe('all');
  });

  it('hides the duel outcome chart for solo practice', async () => {
    renderStats('/stats?mode=solo');

    await screen.findByRole('figure', { name: 'WPM per race' });
    expect(screen.queryByRole('figure', { name: 'Duel outcomes' })).toBeNull();
  });

  it('pages through history and keeps the page in the URL', async () => {
    historyBody = page([item({})], 1, 45);
    renderStats('/stats?mode=duel');

    const nav = await screen.findByRole('navigation', { name: 'Race history pages' });
    expect(within(nav).getByText('Page 1 of 3')).toBeDefined();
    expect(within(nav).getByRole<HTMLButtonElement>('button', { name: 'Previous' }).disabled).toBe(
      true,
    );

    historyBody = page([item({})], 2, 45);
    fireEvent.click(within(nav).getByRole('button', { name: 'Next' }));

    await waitFor(() => {
      expect(location()).toBe('/stats?mode=duel&page=2');
    });
    expect(await within(nav).findByText('Page 2 of 3')).toBeDefined();
    expect(requested('/me/races')).toContain('/api/v1/me/races?page=2&pageSize=20&mode=duel');

    // Changing a filter goes back to the first page.
    fireEvent.change(screen.getByRole('combobox', { name: 'Range' }), {
      target: { value: 'all' },
    });
    await waitFor(() => {
      expect(location()).toBe('/stats?range=all&mode=duel');
    });
  });

  it('shows an empty state with links to race when there are no races in range (FR-STATS-8)', async () => {
    statsBody = EMPTY_STATS;
    historyBody = page([]);
    renderStats();

    expect(await screen.findByRole('heading', { name: 'No races in this range' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Practice solo' }).getAttribute('href')).toBe(
      '/practice',
    );
    expect(screen.getByRole('link', { name: 'Create a race' }).getAttribute('href')).toBe('/');
    expect(screen.queryByRole('figure')).toBeNull();
    expect(await screen.findByText('No races saved yet.')).toBeDefined();
  });

  it('shows loading states while the data is on its way (FR-UI-1)', () => {
    fetchMock.mockReturnValue(new Promise<Response>(() => undefined));
    renderStats();

    expect(screen.getByRole('heading', { level: 1, name: 'Your stats' })).toBeDefined();
    expect(screen.getByText('Loading your stats')).toBeDefined();
    // History waits for the overview so it doesn't jump when the skeleton is replaced.
    expect(screen.queryByRole('heading', { name: 'Race history' })).toBeNull();
    // ...but both requests have already started.
    expect(requested('/me/stats')).toHaveLength(1);
    expect(requested('/me/races')).toHaveLength(1);
  });

  it('shows the history loading state if it is slower than the overview', async () => {
    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : '';
      return url.startsWith('/api/v1/me/stats')
        ? Promise.resolve(json(STATS))
        : new Promise<Response>(() => undefined);
    });
    renderStats();

    expect(await screen.findByText('Loading race history')).toBeDefined();
  });

  it('shows an error with Retry when stats fail, and recovers (FR-UI-1)', async () => {
    let fail = true;
    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : '';
      if (url.startsWith('/api/v1/me/stats') && fail) {
        return Promise.resolve(
          json({ error: { code: 'INTERNAL', message: 'Something went wrong.' } }, 500),
        );
      }
      return Promise.resolve(json(url.startsWith('/api/v1/me/stats') ? STATS : HISTORY));
    });
    renderStats();

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('heading', { name: "Couldn't load your stats" })).toBeDefined();

    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('figure', { name: 'WPM per race' })).toBeDefined();
  });

  it('shows an error with Retry when history fails', async () => {
    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : '';
      return Promise.resolve(
        url.startsWith('/api/v1/me/races')
          ? json({ error: { code: 'INTERNAL', message: 'Something went wrong.' } }, 500)
          : json(STATS),
      );
    });
    renderStats();

    const alert = await screen.findByRole('alert');
    expect(
      within(alert).getByRole('heading', { name: "Couldn't load your race history" }),
    ).toBeDefined();
    expect(screen.getByRole('figure', { name: 'WPM per race' })).toBeDefined();
  });
});
