import { NICKNAME_STORAGE_KEY } from '@keyclashr/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  raceStore,
  type InRoomState,
  type RaceClientState,
  type RaceStoreState,
} from '../features/race';
import {
  CODE,
  countdownRoom,
  lobbyRoom,
  racingRoom,
  resultsRoom,
} from '../features/race/testFixtures';
import RoomPage from './RoomPage';

const initialState = raceStore.getState();
let joinRoom: ReturnType<typeof vi.fn<RaceStoreState['joinRoom']>>;
let releaseRoom: ReturnType<typeof vi.fn<RaceStoreState['releaseRoom']>>;
const fetchMock = vi.fn<typeof fetch>();

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const asGuest = () =>
  fetchMock.mockResolvedValue(
    json({ error: { code: 'UNAUTHENTICATED', message: 'Not logged in' } }, 401),
  );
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
  vi.stubGlobal('fetch', fetchMock);
  asGuest();
  localStorage.clear();
  sessionStorage.clear();
  joinRoom = vi.fn<RaceStoreState['joinRoom']>();
  releaseRoom = vi.fn<RaceStoreState['releaseRoom']>();
  // Store actions are stubbed: these tests cover the page, not the socket.
  raceStore.setState({ joinRoom, releaseRoom });
});

afterEach(() => {
  raceStore.setState(initialState, true);
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function renderRoom(path = `/r/${CODE.toLowerCase()}`, race?: RaceClientState) {
  if (race) raceStore.setState({ race });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<p>Home page</p>} />
          <Route path="/r/:code" element={<RoomPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const seated = (room: InRoomState['room'], connection: InRoomState['connection'] = 'online') =>
  ({
    status: 'inRoom',
    code: CODE,
    seatId: 'A',
    room,
    connection,
    clockOffsetMs: 0,
  }) satisfies InRoomState;

describe('RoomPage', () => {
  it('uppercases the code for the heading and title', () => {
    renderRoom();
    expect(screen.getByRole('heading', { level: 1, name: `Room ${CODE}` })).toBeTruthy();
    expect(document.title).toBe(`Room ${CODE} · KeyClashr`);
  });

  it('asks a guest with no saved nickname for one before joining (FR-ROOM-2)', async () => {
    renderRoom();
    expect(await screen.findByRole('heading', { name: 'Pick a nickname to join' })).toBeTruthy();
    expect(joinRoom).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Nickname'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join race' }));
    expect(screen.getByText('Use 3-20 letters, numbers or underscores')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Nickname'));
    expect(joinRoom).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Nickname'), { target: { value: 'speedy_kim' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join race' }));
    expect(localStorage.getItem(NICKNAME_STORAGE_KEY)).toBe('speedy_kim');
    expect(joinRoom).toHaveBeenCalledWith(CODE, 'speedy_kim');
  });

  it('waits for the session check before asking for a nickname', () => {
    fetchMock.mockReturnValue(new Promise<Response>(() => undefined));
    renderRoom();
    expect(screen.getByText('Checking your session')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Pick a nickname to join' })).toBeNull();
    expect(joinRoom).not.toHaveBeenCalled();
  });

  it('joins a logged-in user without a nickname prompt (they race as their username)', async () => {
    asUser();
    renderRoom();
    expect(await screen.findByText('Joining room…')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Pick a nickname to join' })).toBeNull();
    expect(joinRoom).toHaveBeenCalledWith(CODE, undefined);
  });

  it('falls back to the nickname prompt if the session check fails', async () => {
    fetchMock.mockResolvedValue(json({ error: { code: 'INTERNAL', message: 'Boom' } }, 500));
    renderRoom();
    expect(await screen.findByRole('heading', { name: 'Pick a nickname to join' })).toBeTruthy();
    expect(joinRoom).not.toHaveBeenCalled();
  });

  it('joins straight away with a saved nickname, and releases on unmount (§15.3)', () => {
    localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
    const { unmount } = renderRoom();
    expect(joinRoom).toHaveBeenCalledWith(CODE, 'kim');
    expect(screen.getByText('Joining room…')).toBeTruthy();
    unmount();
    expect(releaseRoom).toHaveBeenCalled();
  });

  it('skips the nickname prompt when already seated (room just created)', () => {
    renderRoom(undefined, seated(lobbyRoom()));
    expect(screen.queryByRole('heading', { name: 'Pick a nickname to join' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Players' })).toBeTruthy();
  });

  it('shows "not found" for a code that cannot exist, without connecting', () => {
    renderRoom('/r/nope!');
    expect(screen.getByText("This room doesn't exist or has expired")).toBeTruthy();
    expect(joinRoom).not.toHaveBeenCalled();
  });

  it.each([
    ['ROOM_NOT_FOUND', "This room doesn't exist or has expired"],
    ['ROOM_FULL', 'This race already has two players'],
    ['RACE_IN_PROGRESS', 'A race is in progress in this room'],
    ['ALREADY_IN_ROOM', "You're already in this room in another tab"],
  ] as const)('shows the %s join error with a Back home link (FR-ROOM-3)', (error, message) => {
    localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
    renderRoom(undefined, { status: 'joinError', code: CODE, error });
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back home' }).getAttribute('href')).toBe('/');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('offers a retry for other join errors', () => {
    localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
    renderRoom(undefined, { status: 'joinError', code: CODE, error: 'INTERNAL' });
    joinRoom.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(joinRoom).toHaveBeenCalledWith(CODE, 'kim');
  });

  it.each([
    ['lobby', lobbyRoom(), () => screen.getByRole('heading', { name: 'Players' })],
    ['countdown', countdownRoom(Date.now() + 2500), () => screen.getByText('Race starts in')],
    ['racing', racingRoom(), () => screen.getAllByRole('progressbar')],
    ['results', resultsRoom(), () => screen.getByRole('table', { name: 'Race results' })],
  ] as const)('renders the %s phase from the snapshot', (_phase, room, find) => {
    localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
    renderRoom(undefined, seated(room));
    expect(find()).toBeTruthy();
  });

  it('shows the reconnecting banner (FR-DC-6)', () => {
    localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
    renderRoom(undefined, seated(lobbyRoom(), 'reconnecting'));
    expect(screen.getAllByText('Connection lost — reconnecting…').length).toBeGreaterThan(0);
  });

  it("shows the opponent's grace countdown (FR-DC-1)", () => {
    localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
    const room = lobbyRoom();
    const opponent = room.seats[1];
    if (!opponent) throw new Error('fixture has two seats');
    renderRoom(
      undefined,
      seated({
        ...room,
        seats: [
          room.seats[0] ?? opponent,
          { ...opponent, connection: 'disconnected', graceEndsAt: Date.now() + 11_500 },
        ],
      }),
    );
    expect(screen.getByText('lee disconnected — waiting 12s')).toBeTruthy();
  });

  it.each([
    ['lobby', lobbyRoom()],
    ['results', resultsRoom()],
  ] as const)('Leave room in the %s leaves and navigates home (FR-ROOM-7)', (_phase, room) => {
    localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
    const leaveRoom = vi.fn<RaceStoreState['leaveRoom']>();
    raceStore.setState({ leaveRoom });
    renderRoom(undefined, seated(room));
    fireEvent.click(screen.getByRole('button', { name: 'Leave room' }));
    expect(leaveRoom).toHaveBeenCalledOnce();
    expect(screen.getByText('Home page')).toBeTruthy();
  });

  it('shows server notices until dismissed', () => {
    localStorage.setItem(NICKNAME_STORAGE_KEY, 'kim');
    raceStore.setState({ notice: { code: 'RATE_LIMITED', message: 'Slow down' } });
    renderRoom(undefined, seated(lobbyRoom()));
    expect(screen.getByRole('alert').textContent).toContain('Slow down');
  });
});
