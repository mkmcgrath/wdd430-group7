import type { ProgressPayload } from '@keyclashr/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProgressThrottle } from './progressThrottle';

const at = (position: number): ProgressPayload => ({
  position,
  totalKeystrokes: position,
  errorKeystrokes: 0,
});

describe('createProgressThrottle (FR-RACE-4)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends the first update at once', () => {
    const send = vi.fn();
    createProgressThrottle(send, 150).update(at(1));
    expect(send).toHaveBeenCalledExactlyOnceWith(at(1));
  });

  it('does not send the starting position, which the server already has', () => {
    const send = vi.fn();
    createProgressThrottle(send, 150).update(at(0));
    vi.advanceTimersByTime(500);
    expect(send).not.toHaveBeenCalled();
  });

  it('sends at most once per interval, with the newest value on the trailing edge', () => {
    const send = vi.fn();
    const throttle = createProgressThrottle(send, 150);
    throttle.update(at(1));
    throttle.update(at(2));
    vi.advanceTimersByTime(50);
    throttle.update(at(3));
    expect(send).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(100);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith(at(3));
  });

  it('sends immediately when the passage is completed, skipping the wait', () => {
    const send = vi.fn();
    const throttle = createProgressThrottle(send, 150);
    throttle.update(at(1));
    throttle.update(at(11), true);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith(at(11));
    vi.advanceTimersByTime(500);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('skips a value the server already has', () => {
    const send = vi.fn();
    const throttle = createProgressThrottle(send, 150);
    throttle.update(at(1));
    vi.advanceTimersByTime(200);
    throttle.update(at(1));
    expect(send).toHaveBeenCalledOnce();
  });

  it('drops a queued value when it returns to the last sent one (typed, then backspaced)', () => {
    const send = vi.fn();
    const throttle = createProgressThrottle(send, 150);
    throttle.update(at(1));
    throttle.update({ position: 1, totalKeystrokes: 2, errorKeystrokes: 1 });
    throttle.update(at(1));
    vi.advanceTimersByTime(500);
    expect(send).toHaveBeenCalledOnce();
  });

  it('sends nothing after dispose', () => {
    const send = vi.fn();
    const throttle = createProgressThrottle(send, 150);
    throttle.update(at(1));
    throttle.update(at(2));
    throttle.dispose();
    vi.advanceTimersByTime(500);
    expect(send).toHaveBeenCalledOnce();
  });
});
