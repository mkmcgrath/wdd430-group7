import { err, NICKNAME_STORAGE_KEY, ok, type JoinedRoom, type Result } from '@keyclashr/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { raceStore, type RaceStoreState } from '../features/race/raceStore';
import { CODE, joined } from '../features/race/testFixtures';
import HomePage, { createErrorMessage, SLOW_CREATE_HINT_MS } from './HomePage';

const initialState = raceStore.getState();
const fetchMock = vi.fn<typeof fetch>();
let createRoom: ReturnType<typeof vi.fn<RaceStoreState['createRoom']>>;
let leaveRoom: ReturnType<typeof vi.fn<RaceStoreState['leaveRoom']>>;
let releaseRoom: ReturnType<typeof vi.fn<RaceStoreState['releaseRoom']>>;

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const asUser = () =>
  fetchMock.mockResolvedValue(
    json(
      {
        id: '0b6c1b0e-4a9b-4d47-9a43-6f2b3c1d2e4f',
        username: 'bryson',
        createdAt: '2026-12-01T10:00:00.000Z',
      },
      200,
    ),
  );

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue(
    json({ error: { code: 'UNAUTHORIZED', message: 'Not logged in' } }, 401),
  );
  createRoom = vi.fn<RaceStoreState['createRoom']>();
  leaveRoom = vi.fn<RaceStoreState['leaveRoom']>();
  releaseRoom = vi.fn<RaceStoreState['releaseRoom']>();
  // Store actions are stubbed: these tests cover the page, not the socket.
  raceStore.setState({ createRoom, leaveRoom, releaseRoom });
});

afterEach(() => {
  raceStore.setState(initialState, true);
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function RoomStub() {
  const { code } = useParams();
  return <p>Room page {code}</p>;
}

function renderHome() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/r/:code" element={<RoomStub />} />
          <Route path="/practice" element={<p>Practice page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const nicknameField = () => screen.getByLabelText('Nickname');
const createButton = () => screen.getByRole('button', { name: /^Creat(e a race|ing race…)$/ });
const joinButton = () => screen.getByRole('button', { name: 'Join race' });
const codeField = () => screen.getByLabelText('Room code');

function deferred() {
  let resolve: (value: Result<JoinedRoom>) => void = () => undefined;
  const promise = new Promise<Result<JoinedRoom>>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('HomePage', () => {
  it('shows the name, description and three actions (FR-HOME-1)', () => {
    renderHome();
    expect(screen.getByRole('heading', { level: 1, name: 'KeyClashr' })).toBeTruthy();
    expect(screen.getByText(/Real-time 1v1 typing races/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Create a race' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Join a race' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Practice solo' }).getAttribute('href')).toBe(
      '/practice',
    );
    expect(document.title).toBe('KeyClashr');
  });

  it('prefills the saved nickname and enables racing (FR-HOME-2)', () => {
    localStorage.setItem(NICKNAME_STORAGE_KEY, 'speedy_kim');
    renderHome();
    expect(nicknameField()).toHaveProperty('value', 'speedy_kim');
    expect(createButton()).toHaveProperty('disabled', false);
    expect(joinButton()).toHaveProperty('disabled', false);
  });

  it('disables create and join until the nickname is valid, with an inline message (FR-HOME-2)', () => {
    renderHome();
    expect(createButton()).toHaveProperty('disabled', true);
    expect(joinButton()).toHaveProperty('disabled', true);
    expect(screen.getByText('Pick a nickname to create or join a race.')).toBeTruthy();
    expect(createButton().getAttribute('aria-describedby')).toBeTruthy();

    fireEvent.change(nicknameField(), { target: { value: 'ab' } });
    fireEvent.blur(nicknameField());
    expect(screen.getByText('Use 3-20 letters, numbers or underscores')).toBeTruthy();
    expect(nicknameField().getAttribute('aria-invalid')).toBe('true');
    expect(createButton()).toHaveProperty('disabled', true);

    fireEvent.change(nicknameField(), { target: { value: 'abc' } });
    expect(screen.queryByText('Use 3-20 letters, numbers or underscores')).toBeNull();
    expect(createButton()).toHaveProperty('disabled', false);
    expect(joinButton()).toHaveProperty('disabled', false);
    expect(createButton().getAttribute('aria-describedby')).toBeNull();
  });

  it('lets a guest practise without a nickname', () => {
    renderHome();
    fireEvent.click(screen.getByRole('link', { name: 'Practice solo' }));
    expect(screen.getByText('Practice page')).toBeTruthy();
  });

  it('skips the nickname for a logged-in user (§5.1)', async () => {
    asUser();
    renderHome();
    expect(await screen.findByText('bryson')).toBeTruthy();
    expect(screen.queryByLabelText('Nickname')).toBeNull();
    expect(createButton()).toHaveProperty('disabled', false);

    createRoom.mockResolvedValue(ok(joined()));
    fireEvent.click(createButton());
    expect(await screen.findByText(`Room page ${CODE}`)).toBeTruthy();
    expect(createRoom).toHaveBeenCalledWith(undefined);
    expect(localStorage.getItem(NICKNAME_STORAGE_KEY)).toBeNull();
  });

  describe('Create a race (FR-HOME-4)', () => {
    it('creates the room, saves the nickname and goes to it', async () => {
      renderHome();
      fireEvent.change(nicknameField(), { target: { value: ' speedy_kim ' } });
      createRoom.mockResolvedValue(ok(joined()));
      fireEvent.click(createButton());
      expect(await screen.findByText(`Room page ${CODE}`)).toBeTruthy();
      expect(createRoom).toHaveBeenCalledExactlyOnceWith('speedy_kim');
      expect(localStorage.getItem(NICKNAME_STORAGE_KEY)).toBe('speedy_kim');
    });

    it('shows progress while creating and ignores a second click', async () => {
      localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
      const reply = deferred();
      createRoom.mockReturnValue(reply.promise);
      renderHome();
      fireEvent.click(createButton());
      expect(await screen.findByRole('button', { name: 'Creating race…' })).toHaveProperty(
        'disabled',
        true,
      );
      expect(screen.getByRole('status').textContent).toBe('Creating race');
      fireEvent.click(createButton());
      expect(createRoom).toHaveBeenCalledOnce();

      await act(async () => {
        reply.resolve(ok(joined()));
        await reply.promise;
      });
      expect(screen.getByText(`Room page ${CODE}`)).toBeTruthy();
    });

    it('mentions the cold start when creating is slow', async () => {
      localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
      createRoom.mockReturnValue(deferred().promise);
      renderHome();
      vi.useFakeTimers();
      fireEvent.click(createButton());
      await act(async () => {
        await vi.dynamicImportSettled();
      });
      expect(screen.queryByText(/waking up/)).toBeNull();
      act(() => {
        vi.advanceTimersByTime(SLOW_CREATE_HINT_MS);
      });
      expect(screen.getByText(/The server may be waking up/)).toBeTruthy();
    });

    it('stays on the page with an error when the server refuses, and releases the socket', async () => {
      localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
      createRoom.mockResolvedValue(err('RATE_LIMITED', 'Too many rooms created. Try again later'));
      renderHome();
      fireEvent.click(createButton());
      expect((await screen.findByRole('alert')).textContent).toBe(
        createErrorMessage('RATE_LIMITED'),
      );
      expect(releaseRoom).toHaveBeenCalledOnce();
      expect(createButton()).toHaveProperty('disabled', false);
      expect(screen.queryByText(/Room page/)).toBeNull();
    });

    it('gives up the seat if the user left Home before the room was created', async () => {
      localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
      const reply = deferred();
      createRoom.mockReturnValue(reply.promise);
      const { unmount } = renderHome();
      fireEvent.click(createButton());
      await screen.findByRole('button', { name: 'Creating race…' });
      unmount();
      await act(async () => {
        reply.resolve(ok(joined()));
        await reply.promise;
      });
      expect(leaveRoom).toHaveBeenCalledOnce();
    });

    it.each([
      ['RATE_LIMITED', "You've created a lot of races. Wait a minute and try again."],
      ['SERVER_BUSY', 'The server is full right now. Try again in a minute.'],
      [
        'ALREADY_IN_ROOM',
        "You're already in a race in another tab. Leave it first, then try again.",
      ],
      ['INTERNAL', "Couldn't create a race. Check your connection and try again."],
      ['INVALID_PAYLOAD', "Couldn't create a race. Check your connection and try again."],
    ] as const)('explains %s', (code, message) => {
      expect(createErrorMessage(code)).toBe(message);
    });
  });

  describe('Join a race (FR-HOME-3, FR-HOME-5)', () => {
    beforeEach(() => {
      localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
    });

    it('uppercases and trims the code, then goes to the room page', () => {
      renderHome();
      fireEvent.change(codeField(), { target: { value: '  abcd23 ' } });
      fireEvent.click(joinButton());
      expect(screen.getByText('Room page ABCD23')).toBeTruthy();
      expect(createRoom).not.toHaveBeenCalled();
    });

    it('also joins on Enter', () => {
      renderHome();
      fireEvent.change(codeField(), { target: { value: 'abcd23' } });
      const form = codeField().closest('form');
      if (!form) throw new Error('the code field is in a form');
      fireEvent.submit(form);
      expect(screen.getByText('Room page ABCD23')).toBeTruthy();
    });

    it.each(['', 'abc', 'abcd2!', 'abcdefg'])(
      'shows an inline error for %j, focuses the field and stays',
      (code) => {
        renderHome();
        fireEvent.change(codeField(), { target: { value: code } });
        fireEvent.click(joinButton());
        expect(screen.getByText('Room codes are 6 letters or numbers')).toBeTruthy();
        expect(codeField().getAttribute('aria-invalid')).toBe('true');
        expect(document.activeElement).toBe(codeField());
        expect(screen.queryByText(/Room page/)).toBeNull();

        fireEvent.change(codeField(), { target: { value: 'abcd2' } });
        expect(screen.queryByText('Room codes are 6 letters or numbers')).toBeNull();
      },
    );

    it("saves a guest's edited nickname before joining", () => {
      renderHome();
      fireEvent.change(nicknameField(), { target: { value: 'new_name' } });
      fireEvent.change(codeField(), { target: { value: 'abcd23' } });
      fireEvent.click(joinButton());
      expect(localStorage.getItem(NICKNAME_STORAGE_KEY)).toBe('new_name');
    });
  });
});
