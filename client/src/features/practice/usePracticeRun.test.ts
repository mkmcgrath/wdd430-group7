import { SAMPLE_INTERVAL_MS, wpm } from '@keyclashr/shared';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePracticeRun } from './usePracticeRun';

const PASSAGE = { id: '3f1c8a52-6d7e-4b9a-8c21-5e4f3a2b1c0d', text: 'the cat sat' };
const START = new Date('2026-12-09T12:00:00.000Z').getTime();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
});

function renderRun() {
  const hook = renderHook(() => usePracticeRun(PASSAGE));
  const type = (value: string) => {
    act(() => {
      hook.result.current.handleInputChange(value);
    });
  };
  const wait = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  };
  return { hook, type, wait };
}

describe('usePracticeRun', () => {
  it('keeps the clock at zero until the first keystroke (FR-SOLO-2)', () => {
    const { hook, wait } = renderRun();
    wait(5000);
    expect(hook.result.current.started).toBe(false);
    expect(hook.result.current.elapsedMs).toBe(0);
    expect(hook.result.current.liveWpm).toBe(0);
  });

  it('runs the clock and live WPM from the first keystroke (FR-SOLO-3)', () => {
    const { hook, type, wait } = renderRun();
    wait(3000);
    type('t');
    type('th');
    type('the');
    type('the ');
    wait(2000);

    expect(hook.result.current.started).toBe(true);
    expect(hook.result.current.elapsedMs).toBe(2000);
    expect(hook.result.current.liveWpm).toBe(wpm(4, 2000));
    expect(hook.result.current.liveAccuracy).toBe(1);
  });

  it('counts errors in the live accuracy', () => {
    const { hook, type } = renderRun();
    type('x');
    type('');
    type('t');
    expect(hook.result.current.liveAccuracy).toBe(0.5);
  });

  it('finishes with the completing keystroke time, samples and the result (FR-SOLO-4)', () => {
    const { hook, type, wait } = renderRun();
    type('t');
    for (const value of ['th', 'the', 'the ', 'c', 'ca', 'cat', 'cat ']) {
      wait(500);
      type(value);
    }
    wait(1500);
    type('s');
    type('sa');
    wait(200);
    type('sat');
    wait(10_000);

    const { result, finished, elapsedMs } = hook.result.current;
    expect(finished).toBe(true);
    // 7 × 500 + 1500 + 200: the time of the last keystroke, not of the 10 s wait after it.
    expect(elapsedMs).toBe(5200);
    expect(result?.input.durationMs).toBe(5200);
    expect(result?.wpm).toBe(wpm(11, 5200));
    expect(result?.accuracy).toBe(1);
    expect(result?.input.totalKeystrokes).toBe(11);

    const samples = result?.input.wpmSamples ?? [];
    expect(samples.map((sample) => sample.t)).toEqual([1, 2, 3, 4, 5, 5.2]);
    expect(samples.at(-1)).toEqual({ t: 5.2, wpm: wpm(11, 5200) });
  });

  it('stops sampling after the finish', () => {
    const { hook, type, wait } = renderRun();
    for (const value of ['the', 'the ', 'cat', 'cat ', 'sat']) type(value);
    const samples = hook.result.current.result?.input.wpmSamples;
    wait(SAMPLE_INTERVAL_MS * 5);
    expect(hook.result.current.result?.input.wpmSamples).toEqual(samples);
  });
});
