import { MAX_WPM_SAMPLES, practiceResultInputSchema, wpm } from '@keyclashr/shared';
import { describe, expect, it } from 'vitest';
import {
  buildPracticeResult,
  elapsedMsAt,
  initialPracticeClock,
  practiceClockReducer,
  type PracticeClock,
  type PracticeClockAction,
} from './practiceClock';

const PASSAGE_ID = '3f1c8a52-6d7e-4b9a-8c21-5e4f3a2b1c0d';

const run = (actions: PracticeClockAction[], from: PracticeClock = initialPracticeClock) =>
  actions.reduce(practiceClockReducer, from);

describe('practiceClockReducer', () => {
  it('starts on the first keystroke and ignores later ones (FR-SOLO-2)', () => {
    const clock = run([
      { type: 'KEYSTROKE', at: 1000 },
      { type: 'KEYSTROKE', at: 1500 },
    ]);
    expect(clock.startedAt).toBe(1000);
    expect(clock.finishedAt).toBeNull();
  });

  it('records WPM samples in seconds since the start', () => {
    const clock = run([
      { type: 'KEYSTROKE', at: 1000 },
      { type: 'SAMPLE', at: 2000, position: 10 },
      { type: 'SAMPLE', at: 3000, position: 25 },
    ]);
    expect(clock.samples).toEqual([
      { t: 1, wpm: wpm(10, 1000) },
      { t: 2, wpm: wpm(25, 2000) },
    ]);
  });

  it('ignores samples before the start and after the finish', () => {
    const before = run([{ type: 'SAMPLE', at: 500, position: 3 }]);
    expect(before).toBe(initialPracticeClock);

    const finished = run([
      { type: 'KEYSTROKE', at: 0 },
      { type: 'FINISH', at: 4000, charCount: 20 },
    ]);
    expect(run([{ type: 'SAMPLE', at: 5000, position: 20 }], finished)).toBe(finished);
  });

  it('finishes at the given time with a final sample for the whole passage', () => {
    const clock = run([
      { type: 'KEYSTROKE', at: 1000 },
      { type: 'SAMPLE', at: 2000, position: 8 },
      { type: 'FINISH', at: 7000, charCount: 50 },
    ]);
    expect(clock.finishedAt).toBe(7000);
    expect(clock.samples.at(-1)).toEqual({ t: 6, wpm: wpm(50, 6000) });
  });

  it('only finishes once, and never before the start', () => {
    expect(run([{ type: 'FINISH', at: 1000, charCount: 10 }])).toBe(initialPracticeClock);

    const finished = run([
      { type: 'KEYSTROKE', at: 0 },
      { type: 'FINISH', at: 3000, charCount: 10 },
    ]);
    expect(run([{ type: 'FINISH', at: 9000, charCount: 10 }], finished)).toBe(finished);
  });

  it('gives a finish in the same millisecond a duration of 1 ms', () => {
    const clock = run([
      { type: 'KEYSTROKE', at: 1000 },
      { type: 'FINISH', at: 1000, charCount: 1 },
    ]);
    expect(clock.finishedAt).toBe(1001);
  });

  it('caps the samples at MAX_WPM_SAMPLES, keeping room for the final one (§13.3)', () => {
    const actions: PracticeClockAction[] = [{ type: 'KEYSTROKE', at: 0 }];
    for (let second = 1; second <= MAX_WPM_SAMPLES + 5; second++) {
      actions.push({ type: 'SAMPLE', at: second * 1000, position: second });
    }
    const running = run(actions);
    expect(running.samples).toHaveLength(MAX_WPM_SAMPLES - 1);

    const finished = run([{ type: 'FINISH', at: 700_000, charCount: 400 }], running);
    expect(finished.samples).toHaveLength(MAX_WPM_SAMPLES);
    expect(finished.samples.at(-1)).toEqual({ t: 700, wpm: wpm(400, 700_000) });
  });
});

describe('elapsedMsAt', () => {
  it('is 0 before the start, live while running, and frozen at the finish', () => {
    expect(elapsedMsAt(initialPracticeClock, 5000)).toBe(0);

    const running = run([{ type: 'KEYSTROKE', at: 1000 }]);
    expect(elapsedMsAt(running, 3500)).toBe(2500);
    expect(elapsedMsAt(running, 500)).toBe(0);

    const finished = run([{ type: 'FINISH', at: 4000, charCount: 10 }], running);
    expect(elapsedMsAt(finished, 99_000)).toBe(3000);
  });
});

describe('buildPracticeResult', () => {
  const source = (clock: PracticeClock) => ({
    passageId: PASSAGE_ID,
    charCount: 50,
    clock,
    totalKeystrokes: 60,
    errorKeystrokes: 6,
  });

  it('is null until the attempt finishes', () => {
    expect(buildPracticeResult(source(initialPracticeClock))).toBeNull();
    expect(buildPracticeResult(source(run([{ type: 'KEYSTROKE', at: 0 }])))).toBeNull();
  });

  it('builds a valid POST /practice-results body plus the shown WPM and accuracy', () => {
    const clock = run([
      { type: 'KEYSTROKE', at: 1000 },
      { type: 'SAMPLE', at: 2000, position: 10 },
      { type: 'FINISH', at: 13_000, charCount: 50 },
    ]);
    const result = buildPracticeResult(source(clock));

    expect(result).toEqual({
      input: {
        passageId: PASSAGE_ID,
        durationMs: 12_000,
        totalKeystrokes: 60,
        errorKeystrokes: 6,
        wpmSamples: clock.samples,
      },
      wpm: 50,
      accuracy: 0.9,
    });
    expect(practiceResultInputSchema.safeParse(result?.input).success).toBe(true);
  });
});
