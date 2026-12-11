import type { PassageDTO } from '@keyclashr/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PracticePage from './PracticePage';

const PASSAGE: PassageDTO = {
  id: '3f1c8a52-6d7e-4b9a-8c21-5e4f3a2b1c0d',
  text: 'the cat sat',
  source: 'Team-written',
  difficulty: 'EASY',
  charCount: 11,
};
const OTHER: PassageDTO = {
  id: '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d',
  text: 'a dog ran',
  source: 'Mary Shelley, Frankenstein (1818)',
  difficulty: 'EASY',
  charCount: 9,
};
const USER = {
  id: '0b6c1b0e-4a9b-4d47-9a43-6f2b3c1d2e4f',
  username: 'bryson',
  createdAt: '2026-12-01T10:00:00.000Z',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const unauthorized = () => json({ error: { code: 'UNAUTHORIZED', message: 'Not logged in' } }, 401);

const fetchMock = vi.fn<typeof fetch>();
/** Passages served in order by `GET /passages/random`; the last one repeats. */
let passages: (PassageDTO | Response)[];
let me: () => Response;
let practiceResultResponses: Response[];

const urlOf = (input: Parameters<typeof fetch>[0]): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

beforeEach(() => {
  passages = [PASSAGE];
  me = unauthorized;
  practiceResultResponses = [json({ raceId: '0b6c1b0e-4a9b-4d47-9a43-6f2b3c1d2e4f' }, 201)];
  fetchMock.mockImplementation((input) => {
    const url = urlOf(input);
    if (url.startsWith('/api/v1/auth/me')) return Promise.resolve(me());
    if (url.startsWith('/api/v1/practice-results')) {
      const response = practiceResultResponses.shift();

      if (!response) {
        throw new Error('No practice result response queued');
      }

      return Promise.resolve(response);
    }
    if (url.startsWith('/api/v1/passages/random')) {
      const next = passages.length > 1 ? passages.shift() : passages[0];
      if (next === undefined) throw new Error('no passage queued');
      return Promise.resolve(next instanceof Response ? next : json(next));
    }
    return Promise.resolve(json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function renderPractice() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/practice']}>
        <Routes>
          <Route path="/practice" element={<PracticePage />} />
          <Route path="/" element={<p>Home page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const input = () => screen.getByLabelText<HTMLInputElement>('Type the passage');
const findInput = () => screen.findByLabelText<HTMLInputElement>('Type the passage');
const type = (value: string) => {
  fireEvent.change(input(), { target: { value } });
};
const typeWholePassage = (words = ['the', 'the ', 'cat', 'cat ', 'sat']) => {
  for (const value of words) type(value);
};
const stat = (label: string) => {
  const term = screen.getByText(label, { selector: 'dt' });
  return term.nextElementSibling?.textContent;
};
const passageRequests = () =>
  fetchMock.mock.calls.map(([request]) => urlOf(request)).filter((url) => url.includes('passages'));

describe('PracticePage (FR-SOLO-*)', () => {
  it('shows a loading skeleton, then the passage with the input focused (FR-SOLO-1)', async () => {
    renderPractice();
    expect(screen.getByRole('heading', { level: 1, name: 'Solo practice' })).toBeDefined();
    expect(screen.getByRole('status').textContent).toBe('Loading a passage…');

    expect(await findInput()).toBe(document.activeElement);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('the cat sat', { selector: '.sr-only' })).toBeDefined();
    expect(screen.getByText('Passage: Team-written')).toBeDefined();
    expect(passageRequests()).toEqual(['/api/v1/passages/random']);
  });

  it('shows an error with Retry when the passage fails to load', async () => {
    passages = [
      json({ error: { code: 'INTERNAL', message: 'Something went wrong on the server.' } }, 500),
      PASSAGE,
    ];
    renderPractice();

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText("Couldn't load a passage")).toBeDefined();
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await findInput()).toBeDefined();
  });

  it('says so when there are no passages at all (404)', async () => {
    passages = [json({ error: { code: 'NOT_FOUND', message: 'No passages found' } }, 404)];
    renderPractice();

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('No passages available')).toBeDefined();
    expect(within(alert).getByText('No passages found')).toBeDefined();
  });

  it('starts the timer on the first keystroke, not before (FR-SOLO-2)', async () => {
    renderPractice();
    await findInput();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });

    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(stat('Time')).toBe('0:00');
    expect(screen.getByText('The timer starts when you type the first character.')).toBeDefined();

    type('t');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(stat('Time')).toBe('0:02');
    expect(screen.getByText('Press Esc to restart this passage.')).toBeDefined();
  });

  it('shows live WPM, accuracy and progress while typing (FR-SOLO-3)', async () => {
    renderPractice();
    await findInput();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });

    // The input holds the current word only: "the " commits, then "cx" has one error.
    type('the');
    type('the ');
    type('c');
    type('cx');
    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(input().getAttribute('aria-invalid')).toBe('true');
    // 5 of 6 keystrokes right.
    expect(stat('Accuracy')).toBe('83.3%');
    // Position 5 ("the c") in 3 s: (5 / 5) / 0.05 min = 20 WPM.
    expect(stat('WPM')).toBe('20');
    const progress = screen.getByRole('progressbar', { name: 'Progress' });
    expect(progress.getAttribute('aria-valuenow')).toBe('45');
    expect(progress.getAttribute('aria-valuetext')).toBe('45 percent, 20 words per minute');
  });

  it('shows the results when the passage is done (FR-SOLO-4)', async () => {
    renderPractice();
    await findInput();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });

    type('t');
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    typeWholePassage();

    const heading = screen.getByRole('heading', { level: 2, name: 'Finished!' });
    expect(document.activeElement).toBe(heading);
    // 11 characters in 6 s: (11 / 5) / 0.1 min = 22 WPM.
    expect(stat('WPM')).toBe('22');
    expect(stat('Accuracy')).toBe('100.0%');
    expect(stat('Time')).toBe('6.0 s');
    expect(screen.queryByLabelText('Type the passage')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restart' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back home' }).getAttribute('href')).toBe('/');

    // WPM-over-time chart with a table alternative, from the run's samples.
    const figure = screen.getByRole('figure', { name: 'WPM over time' });
    fireEvent.click(within(figure).getByRole('button', { name: 'View as table' }));
    const table = within(figure).getByRole('table', { name: 'WPM over time' });
    expect(within(table).getByRole('columnheader', { name: 'You WPM' })).toBeDefined();
    expect(within(table).getAllByRole('rowheader').length).toBeGreaterThan(0);
  });

  it('loads another passage, excluding the one just typed (FR-SOLO-4)', async () => {
    passages = [PASSAGE, OTHER];
    renderPractice();
    await findInput();
    typeWholePassage();

    fireEvent.click(screen.getByRole('button', { name: 'Try another passage' }));
    expect(screen.getByRole('status').textContent).toBe('Loading a passage…');
    expect(await findInput()).toBe(document.activeElement);
    expect(screen.getByText('a dog ran', { selector: '.sr-only' })).toBeDefined();
    expect(passageRequests()).toEqual([
      '/api/v1/passages/random',
      `/api/v1/passages/random?exclude=${PASSAGE.id}`,
    ]);
  });

  it('goes back home', async () => {
    renderPractice();
    await findInput();
    typeWholePassage();
    fireEvent.click(screen.getByRole('link', { name: 'Back home' }));
    expect(screen.getByText('Home page')).toBeDefined();
  });

  it('asks guests to log in or sign up to save, and submits nothing (FR-SOLO-6)', async () => {
    renderPractice();
    await findInput();
    typeWholePassage();

    const prompt = await screen.findByText(/to save your results\.$/);
    expect(prompt.textContent).toBe('Log in or create an account to save your results.');
    expect(within(prompt).getByRole('link', { name: 'Log in' }).getAttribute('href')).toBe(
      '/login',
    );
    expect(
      within(prompt).getByRole('link', { name: 'create an account' }).getAttribute('href'),
    ).toBe('/register');
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('saves results for a logged-in user', async () => {
    me = () => json(USER);
    renderPractice();

    await findInput();

    await act(async () => {
      await Promise.resolve();
    });

    typeWholePassage();

    expect(await screen.findByText('Saved to your stats!')).toBeDefined();

    expect(
      fetchMock.mock.calls.some(
        ([request, init]) =>
          urlOf(request).includes('/practice-results') && init?.method === 'POST',
      ),
    ).toBe(true);

    expect(screen.queryByText(/to save your results/)).toBeNull();
  });

  it('allows a logged-in user to retry when saving fails', async () => {
    me = () => json(USER);

    practiceResultResponses = [
      json({ error: { code: 'INTERNAL', message: 'Save failed' } }, 500),
      json({ raceId: '0b6c1b0e-4a9b-4d47-9a43-6f2b3c1d2e4f' }, 201),
    ];

    renderPractice();

    await findInput();

    await act(async () => {
      await Promise.resolve();
    });

    typeWholePassage();

    const alert = await screen.findByRole('alert');

    expect(
      within(alert).getByRole('button', {
        name: 'Retry',
      }),
    ).toBeDefined();

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Saved to your stats!')).toBeDefined();

    const saveRequests = fetchMock.mock.calls.filter(
      ([request, init]) => urlOf(request).includes('/practice-results') && init?.method === 'POST',
    );

    expect(saveRequests).toHaveLength(2);
  });

  it('restarts the passage with the Restart button, without submitting (FR-SOLO-7)', async () => {
    renderPractice();
    await findInput();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });

    type('the ');
    type('ca');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(stat('Time')).toBe('0:03');

    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));

    expect(input().value).toBe('');
    expect(input()).toBe(document.activeElement);
    expect(stat('Time')).toBe('0:00');
    expect(
      screen.getByRole('progressbar', { name: 'Progress' }).getAttribute('aria-valuenow'),
    ).toBe('0');
    expect(screen.getByText('the cat sat', { selector: '.sr-only' })).toBeDefined();
    expect(passageRequests()).toHaveLength(1);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('restarts the passage with the Esc key (FR-SOLO-7)', async () => {
    renderPractice();
    await findInput();

    type('the ');
    type('c');
    fireEvent.keyDown(input(), { key: 'Escape' });

    expect(input().value).toBe('');
    expect(screen.getByText('The timer starts when you type the first character.')).toBeDefined();
    expect(passageRequests()).toHaveLength(1);
  });

  it('ignores Esc once the passage is finished', async () => {
    renderPractice();
    await findInput();
    typeWholePassage();

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.getByRole('heading', { level: 2, name: 'Finished!' })).toBeDefined();
  });
});
