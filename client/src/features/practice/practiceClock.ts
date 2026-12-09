import {
  accuracy,
  MAX_WPM_SAMPLES,
  wpm,
  type PracticeResultInput,
  type WpmSample,
} from '@keyclashr/shared';

/**
 * Timing for one solo attempt (FR-SOLO-2). Solo runs entirely on the client (§7.3), so the
 * client keeps the start and finish times and the WPM samples that T-B-5 submits.
 */
export type PracticeClock = Readonly<{
  /** `Date.now()` at the first keystroke; null until then. */
  startedAt: number | null;
  /** `Date.now()` at the keystroke that completed the passage. */
  finishedAt: number | null;
  /** One sample every `SAMPLE_INTERVAL_MS`, plus a final one at the finish (§7.3). */
  samples: readonly WpmSample[];
}>;

export type PracticeClockAction =
  | { type: 'KEYSTROKE'; at: number }
  | { type: 'SAMPLE'; at: number; position: number }
  | { type: 'FINISH'; at: number; charCount: number };

export const initialPracticeClock: PracticeClock = {
  startedAt: null,
  finishedAt: null,
  samples: [],
};

/** Whole milliseconds, at least 1: `durationMs` must be a positive integer (§13.3). */
const durationBetween = (startedAt: number, endedAt: number): number =>
  Math.max(1, Math.round(endedAt - startedAt));

const sampleAt = (elapsedMs: number, position: number): WpmSample => ({
  t: elapsedMs / 1000,
  wpm: wpm(position, elapsedMs),
});

export function practiceClockReducer(
  state: PracticeClock,
  action: PracticeClockAction,
): PracticeClock {
  switch (action.type) {
    case 'KEYSTROKE':
      // FR-SOLO-2: the timer starts on the first keystroke; later ones change nothing here.
      return state.startedAt === null ? { ...state, startedAt: action.at } : state;

    case 'SAMPLE': {
      if (state.startedAt === null || state.finishedAt !== null) return state;
      // Keep one slot free so the final sample always fits under the cap (§13.3).
      if (state.samples.length >= MAX_WPM_SAMPLES - 1) return state;
      const elapsedMs = Math.max(0, action.at - state.startedAt);
      return { ...state, samples: [...state.samples, sampleAt(elapsedMs, action.position)] };
    }

    case 'FINISH': {
      if (state.startedAt === null || state.finishedAt !== null) return state;
      const durationMs = durationBetween(state.startedAt, action.at);
      const finalSample = sampleAt(durationMs, action.charCount);
      return {
        ...state,
        finishedAt: state.startedAt + durationMs,
        samples: [...state.samples.slice(0, MAX_WPM_SAMPLES - 1), finalSample],
      };
    }
  }
}

/** Milliseconds on the clock at `now`: 0 before the first keystroke, frozen after the finish. */
export function elapsedMsAt(clock: PracticeClock, now: number): number {
  if (clock.startedAt === null) return 0;
  const end = clock.finishedAt ?? now;
  return Math.max(0, end - clock.startedAt);
}

/** A finished attempt: what the results view shows, and the body T-B-5 posts. */
export type PracticeResult = Readonly<{
  /** `POST /practice-results` body (§13.3), ready to send as-is. */
  input: PracticeResultInput;
  /** §7.2, the same formula the server uses to recompute it. */
  wpm: number;
  /** 0–1 (§7.2). */
  accuracy: number;
}>;

export type PracticeResultSource = {
  passageId: string;
  charCount: number;
  clock: PracticeClock;
  totalKeystrokes: number;
  errorKeystrokes: number;
};

/** The result of a finished attempt, or null while it is still running. */
export function buildPracticeResult({
  passageId,
  charCount,
  clock,
  totalKeystrokes,
  errorKeystrokes,
}: PracticeResultSource): PracticeResult | null {
  if (clock.startedAt === null || clock.finishedAt === null) return null;
  const durationMs = durationBetween(clock.startedAt, clock.finishedAt);
  return {
    input: {
      passageId,
      durationMs,
      totalKeystrokes,
      errorKeystrokes,
      wpmSamples: [...clock.samples],
    },
    wpm: wpm(charCount, durationMs),
    accuracy: accuracy(totalKeystrokes, errorKeystrokes),
  };
}
