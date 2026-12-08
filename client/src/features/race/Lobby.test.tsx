import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Lobby, type LobbyProps } from './Lobby';
import { CODE, lobbyRoom, seat, waitingRoom } from './testFixtures';

function renderLobby(overrides: Partial<LobbyProps> = {}) {
  const props: LobbyProps = {
    room: lobbyRoom(),
    seatId: 'A',
    online: true,
    onReady: vi.fn(),
    onLeave: vi.fn(),
    ...overrides,
  };
  render(<Lobby {...props} />);
  return props;
}

const readyButton = () => screen.getByRole('button', { name: 'Ready' });

describe('Lobby (FR-ROOM-4/5/7)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the room code and both seats with their badges', () => {
    renderLobby({
      room: lobbyRoom([seat({ seatId: 'A' }), seat({ seatId: 'B', ready: true, isGuest: false })]),
    });
    expect(screen.getByText(CODE)).toBeTruthy();
    expect(screen.getByText('kim')).toBeTruthy();
    expect(screen.getByText('(you)')).toBeTruthy();
    expect(screen.getByText('lee')).toBeTruthy();
    expect(screen.getByText('Registered')).toBeTruthy();
    expect(screen.getByText('Ready', { selector: 'span' })).toBeTruthy();
    expect(screen.getByText('Not ready', { selector: 'span' })).toBeTruthy();
  });

  it('shows an empty seat and disables Ready until the opponent joins', () => {
    renderLobby({ room: waitingRoom() });
    expect(screen.getByText('Waiting for opponent…')).toBeTruthy();
    expect(readyButton().hasAttribute('disabled')).toBe(true);
  });

  it('toggles ready with aria-pressed reflecting my seat', () => {
    const { onReady } = renderLobby();
    expect(readyButton().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(readyButton());
    expect(onReady).toHaveBeenCalledWith(true);
  });

  it('un-readies when already ready', () => {
    const { onReady } = renderLobby({
      room: lobbyRoom([seat({ seatId: 'A', ready: true }), seat({ seatId: 'B' })]),
    });
    expect(readyButton().getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(readyButton());
    expect(onReady).toHaveBeenCalledWith(false);
  });

  it('disables Ready while reconnecting (FR-DC-6)', () => {
    renderLobby({ online: false });
    expect(readyButton().hasAttribute('disabled')).toBe(true);
  });

  it('shows a disconnected opponent', () => {
    renderLobby({
      room: lobbyRoom([
        seat({ seatId: 'A' }),
        seat({ seatId: 'B', connection: 'disconnected', graceEndsAt: 1 }),
      ]),
    });
    expect(screen.getByText('Disconnected')).toBeTruthy();
  });

  it('copies the invite link and announces it', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderLobby();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }));
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/r/${CODE}`);
    expect(screen.getByText('Link copied')).toBeTruthy();
  });

  it('leaves the room', () => {
    const { onLeave } = renderLobby();
    fireEvent.click(screen.getByRole('button', { name: 'Leave room' }));
    expect(onLeave).toHaveBeenCalledOnce();
  });
});
