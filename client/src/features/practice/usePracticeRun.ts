import { accuracy, SAMPLE_INTERVAL_MS, wpm } from '@keyclashr/shared';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useTypingEngine } from '../typing';
import {
  buildPracticeResult,
  elapsedMsAt,
  initialPracticeClock,
  practiceClockReducer,
} from './practiceClock';

/** How often the live time and WPM re-render while typing. */
export const LIVE_TICK_MS = 250;

export type PracticePassage = { id: string; text: string };

/**
 * One solo attempt (FR-SOLO-2/3): the shared typing engine (§7.1) plus the practice clock.
 * Mount it with a new `key` to restart or to switch passages.
 */
export function usePracticeRun(passage: PracticePassage) {
  const engine = useTypingEngine(passage.text);
  const [clock, dispatchClock] = useReducer(practiceClockReducer, initialPracticeClock);
  const { handleInputChange: engineInputChange } = engine;

  // The finish time is the completing keystroke's, not whenever the effect below runs.
  const lastKeystrokeAt = useRef<number | null>(null);

  const handleInputChange = useCallback(
    (value: string) => {
      const at = Date.now();
      lastKeystrokeAt.current = at;
      dispatchClock({ type: 'KEYSTROKE', at });
      engineInputChange(value);
    },
    [engineInputChange],
  );

  const charCount = passage.text.length;
  useEffect(() => {
    if (!engine.finished) return;
    dispatchClock({ type: 'FINISH', at: lastKeystrokeAt.current ?? Date.now(), charCount });
  }, [engine.finished, charCount]);

  const running = clock.startedAt !== null && clock.finishedAt === null;

  // Samples read the latest position without restarting the interval on every keystroke.
  const positionRef = useRef(engine.position);
  useEffect(() => {
    positionRef.current = engine.position;
  }, [engine.position]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      dispatchClock({ type: 'SAMPLE', at: Date.now(), position: positionRef.current });
    }, SAMPLE_INTERVAL_MS);
    return () => {
      clearInterval(id);
    };
  }, [running]);

  const now = useTicker(running, LIVE_TICK_MS);
  const elapsedMs = elapsedMsAt(clock, now);

  const result = buildPracticeResult({
    passageId: passage.id,
    charCount,
    clock,
    totalKeystrokes: engine.totalKeystrokes,
    errorKeystrokes: engine.errorKeystrokes,
  });

  return {
    committed: engine.committed,
    input: engine.input,
    position: engine.position,
    handleInputChange,
    handleKeyDown: engine.handleKeyDown,
    started: clock.startedAt !== null,
    /** True once the result is ready (the render after the completing keystroke). */
    finished: result !== null,
    elapsedMs,
    /** Cosmetic live WPM (FR-SOLO-3); the result uses the full passage and exact duration. */
    liveWpm: wpm(engine.position, elapsedMs),
    liveAccuracy: accuracy(engine.totalKeystrokes, engine.errorKeystrokes),
    result,
  };
}

/** `Date.now()`, refreshed every `intervalMs` while `active`. */
function useTicker(active: boolean, intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => {
      setNow(Date.now());
    }, intervalMs);
    return () => {
      clearInterval(id);
    };
  }, [active, intervalMs]);

  return now;
}
