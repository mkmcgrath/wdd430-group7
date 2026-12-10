import type { RoomSnapshotOf } from '@keyclashr/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Announcer } from './Announcer';
import { RaceView, type RaceViewProps } from './RaceView';
import { racingRoom, seat } from './testFixtures';

/** Racing snapshot whose start/end are relative to the real clock (offset 0). */
const liveRoom = (
  progress: RoomSnapshotOf<'racing'>['progress'] = {},
  { startedAgoMs = 5000, endsInMs = 175_000 } = {},
): RoomSnapshotOf<'racing'> => ({
  ...racingRoom(progress),
  startedAt: Date.now() - startedAgoMs,
  endsAt: Date.now() + endsInMs,
});

function renderRace(overrides: Partial<RaceViewProps> = {}) {
  const props: RaceViewProps = {
    room: liveRoom(),
    seatId: 'A',
    clockOffsetMs: 0,
    online: true,
    sendProgress: vi.fn(),
    ...overrides,
  };
  const view = render(
    <Announcer>
      <RaceView {...props} />
    </Announcer>,
  );
  const rerender = (next: Partial<RaceViewProps>) => {
    view.rerender(
      <Announcer>
        <RaceView {...props} {...next} />
      </Announcer>,
    );
  };
  return { props, rerender };
}

const input = () => screen.getByLabelText<HTMLInputElement>('Type the passage');
const type = (value: string) => {
  fireEvent.change(input(), { target: { value } });
};
const typeWholePassage = () => {
  for (const value of ['the', 'the ', 'cat', 'cat ', 'sat']) type(value);
};

describe('RaceView (FR-RACE-*)', () => {
  it('enables and focuses the input at the start, and announces Go! (FR-RACE-2)', () => {
    renderRace();
    expect(input().hasAttribute('disabled')).toBe(false);
    expect(document.activeElement).toBe(input());
    expect(document.querySelector('[aria-live="assertive"]')?.textContent).toBe('Go!');
  });

  it('sends progress as I type (FR-RACE-4)', () => {
    const { props } = renderRace();
    type('th');
    expect(props.sendProgress).toHaveBeenCalledWith({
      position: 2,
      totalKeystrokes: 2,
      errorKeystrokes: 0,
    });
  });

  it('sends the final position immediately on completion', () => {
    const { props } = renderRace();
    typeWholePassage();
    expect(props.sendProgress).toHaveBeenLastCalledWith({
      position: 11,
      totalKeystrokes: 11,
      errorKeystrokes: 0,
    });
  });

  it('shows both tracks with spoken values (NFR-A11Y-7)', () => {
    renderRace({ room: liveRoom({ B: { position: 5, wpm: 42.4, finished: false } }) });
    const [mine, theirs] = screen.getAllByRole('progressbar');
    expect(mine?.getAttribute('aria-valuetext')).toMatch(/^You: 0 percent, 0 words per minute$/);
    expect(theirs?.getAttribute('aria-valuenow')).toBe('45');
    expect(theirs?.getAttribute('aria-valuetext')).toBe('lee: 45 percent, 42 words per minute');
  });

  it("announces the opponent's milestones politely (NFR-A11Y-6)", () => {
    renderRace({ room: liveRoom({ B: { position: 6, wpm: 40, finished: false } }) });
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe('lee reached 50%');
  });

  it('shows the elapsed time, and a warning only in the last 30 s (FR-RACE-3)', () => {
    const { rerender } = renderRace({ room: liveRoom({}, { startedAgoMs: 65_000 }) });
    expect(screen.getByText('1:05')).toBeTruthy();
    expect(screen.queryByText(/left$/)).toBeNull();
    rerender({ room: liveRoom({}, { endsInMs: 20_000 }) });
    // The view's clock was read at its last tick, so allow for a second of drift.
    expect(screen.getByText(/^0:2[01] left$/)).toBeTruthy();
  });

  it('disables typing while reconnecting (FR-DC-6)', () => {
    const { props } = renderRace({ online: false });
    expect(input().hasAttribute('disabled')).toBe(true);
    expect(props.sendProgress).not.toHaveBeenCalled();
  });

  it('continues from the accepted word prefix and counters after seat reclaim', () => {
    const { props } = renderRace({
      resumeProgress: { position: 6, totalKeystrokes: 9, errorKeystrokes: 2 },
    });
    expect(input().value).toBe('ca');
    expect(props.sendProgress).not.toHaveBeenCalled();
    type('cat');
    expect(props.sendProgress).toHaveBeenCalledWith({
      position: 7,
      totalKeystrokes: 10,
      errorKeystrokes: 2,
    });
  });

  it('shows my result once finished, and the server numbers when confirmed (FR-RACE-6)', () => {
    const { rerender } = renderRace();
    typeWholePassage();
    expect(screen.getByRole('heading', { name: 'You finished!' })).toBeTruthy();
    expect(screen.getByText('Confirming your time…')).toBeTruthy();
    expect(screen.getByText('Waiting for lee to finish.')).toBeTruthy();
    expect(document.querySelector('[aria-live="assertive"]')?.textContent).toBe('You finished!');

    rerender({
      room: liveRoom({
        A: {
          position: 11,
          wpm: 61.6,
          finished: true,
          finishStats: { accuracy: 0.9734, durationMs: 21_440 },
        },
      }),
    });
    expect(screen.getByText('62 WPM · 97.3% accuracy · 21.4 s')).toBeTruthy();
  });

  it('names a missing opponent generically', () => {
    renderRace({ room: { ...liveRoom(), seats: [seat({ seatId: 'A' })] } });
    expect(screen.getByText('Opponent')).toBeTruthy();
  });
});
