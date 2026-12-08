import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Announcer } from './Announcer';
import { Countdown, countdownLabel } from './Countdown';
import { countdownRoom, PASSAGE } from './testFixtures';

describe('countdownLabel', () => {
  it.each([
    [3000, '3'],
    [2001, '3'],
    [2000, '2'],
    [999, '1'],
    [0, 'Go!'],
    [-50, 'Go!'],
  ])('%i ms before the start shows %s', (msLeft, label) => {
    expect(countdownLabel(10_000 + msLeft, 10_000)).toBe(label);
  });
});

describe('Countdown (FR-RACE-1)', () => {
  function renderCountdown(msLeft: number, online = true) {
    const onCancel = vi.fn();
    render(
      <Announcer>
        <Countdown
          room={countdownRoom(Date.now() + msLeft)}
          clockOffsetMs={0}
          online={online}
          onCancel={onCancel}
        />
      </Announcer>,
    );
    return onCancel;
  }

  it('shows the number, announces it assertively, and shows the passage', () => {
    renderCountdown(2500);
    expect(screen.getByText('3', { selector: 'p' })).toBeTruthy();
    const region = document.querySelector('[aria-live="assertive"]');
    expect(region?.textContent).toBe('3');
    expect(screen.getByText(PASSAGE.text, { selector: '.sr-only' })).toBeTruthy();
  });

  it('keeps the typing input disabled', () => {
    renderCountdown(2500);
    expect(screen.getByLabelText('Type the passage').hasAttribute('disabled')).toBe(true);
  });

  it('shows Go! once the start time passes', () => {
    renderCountdown(-10);
    expect(screen.getByText('Go!', { selector: 'p' })).toBeTruthy();
  });

  it('cancels with Not ready (FR-ROOM-6)', () => {
    const onCancel = renderCountdown(2500);
    fireEvent.click(screen.getByRole('button', { name: 'Not ready' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
