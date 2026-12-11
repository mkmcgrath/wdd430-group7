import type { RaceDetailDTO } from '@keyclashr/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SavedRacePage from './SavedRacePage';

const RACE_ID = '11111111-1111-4111-8111-111111111111';

const DUEL: RaceDetailDTO = {
  id: RACE_ID,
  mode: 'DUEL',
  startedAt: '2026-12-10T10:00:00.000Z',
  endedAt: '2026-12-10T10:01:00.000Z',
  passage: {
    id: '22222222-2222-4222-8222-222222222222',
    text: 'The quick brown fox jumps over the lazy dog.',
    source: 'Test passage',
    difficulty: 'EASY',
  },
  participants: [
    {
      displayName: 'Bryson',
      isGuest: false,
      place: 1,
      result: 'WIN',
      status: 'FINISHED',
      wpm: 60,
      accuracy: 0.98,
      durationMs: 30000,
      wpmSamples: [{ t: 1, wpm: 60 }],
    },
    {
      displayName: 'Lee',
      isGuest: true,
      place: 2,
      result: 'LOSS',
      status: 'FINISHED',
      wpm: 45,
      accuracy: 0.95,
      durationMs: 40000,
      wpmSamples: [{ t: 1, wpm: 45 }],
    },
  ],
};

const SOLO: RaceDetailDTO = {
  ...DUEL,
  mode: 'SOLO',
  participants: [
    {
      displayName: 'Bryson',
      isGuest: false,
      place: null,
      result: null,
      status: 'FINISHED',
      wpm: 55,
      accuracy: 0.97,
      durationMs: 35000,
      wpmSamples: [{ t: 1, wpm: 55 }],
    },
  ],
};

const fetchMock = vi.fn<typeof fetch>();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function renderSavedRace() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/races/${RACE_ID}`]}>
        <Routes>
          <Route path="/races/:id" element={<SavedRacePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue(json(DUEL));
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('SavedRacePage', () => {
  it('displays a saved duel and its participants', async () => {
    renderSavedRace();

    expect(await screen.findByText('Head-to-head race')).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'Bryson' })).toBeTruthy();
    expect(screen.getByRole('row', { name: /Lee.*Guest/ })).toBeTruthy();
    expect(screen.getByText('Win')).toBeTruthy();
    expect(screen.getByText('Loss')).toBeTruthy();
  });

  it('charts both players’ WPM over time (FR-SAVED-1)', async () => {
    renderSavedRace();

    const figure = await screen.findByRole('figure', { name: 'WPM over time' });
    expect(
      within(figure).getByText(
        'Bryson peaked at 60 WPM at 1 s and ended at 60 WPM. ' +
          'Lee peaked at 45 WPM at 1 s and ended at 45 WPM.',
      ),
    ).toBeTruthy();
  });

  it('displays a solo practice result', async () => {
    fetchMock.mockResolvedValueOnce(json(SOLO));

    renderSavedRace();

    expect(await screen.findByText('Solo practice')).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'Bryson' })).toBeTruthy();
    expect(screen.queryByText('Lee')).toBeNull();
  });

  it('displays the saved passage and its source', async () => {
    renderSavedRace();

    expect(await screen.findByText('The quick brown fox jumps over the lazy dog.')).toBeTruthy();
    expect(screen.getByText('Source: Test passage')).toBeTruthy();
  });

  it('shows a loading state while retrieving the race', () => {
    fetchMock.mockReturnValue(new Promise<Response>(() => undefined));

    renderSavedRace();

    expect(screen.getByRole('heading', { name: 'Race result' })).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Results' })).toBeNull();
  });

  it('shows an error when the race does not exist', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'NOT_FOUND', message: 'Race not found' } }, 404),
    );

    renderSavedRace();

    expect(await screen.findByRole('heading', { name: 'Race not found' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('allows retrying after an API error', async () => {
    fetchMock
      .mockResolvedValueOnce(
        json({ error: { code: 'INTERNAL', message: 'Race unavailable' } }, 500),
      )
      .mockResolvedValueOnce(json(DUEL));

    renderSavedRace();

    expect(await screen.findByText('Race unavailable')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Head-to-head race')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('requests the correct saved race endpoint', async () => {
    renderSavedRace();

    await screen.findByText('Head-to-head race');

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/races/${RACE_ID}`,
      expect.objectContaining({
        method: 'GET',
        credentials: 'same-origin',
      }),
    );
  });
});
