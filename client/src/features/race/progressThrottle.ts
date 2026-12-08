import { PROGRESS_SEND_INTERVAL_MS, type ProgressPayload } from '@keyclashr/shared';

export type ProgressThrottle = {
  /**
   * Queues the latest progress. Sends at most once per interval (trailing edge, so the newest
   * value always goes out), skips repeats, and sends at once when `immediate` (FR-RACE-4: the
   * passage was just completed).
   */
  update: (payload: ProgressPayload, immediate?: boolean) => void;
  /** Drops anything queued. Call on unmount. */
  dispose: () => void;
};

const samePayload = (a: ProgressPayload, b: ProgressPayload): boolean =>
  a.position === b.position &&
  a.totalKeystrokes === b.totalKeystrokes &&
  a.errorKeystrokes === b.errorKeystrokes;

/** What the server already holds when a race starts: nothing typed. */
export const START_PROGRESS: ProgressPayload = {
  position: 0,
  totalKeystrokes: 0,
  errorKeystrokes: 0,
};

export function createProgressThrottle(
  send: (payload: ProgressPayload) => void,
  intervalMs: number = PROGRESS_SEND_INTERVAL_MS,
  now: () => number = Date.now,
  /** The server's current value, so re-sending it is skipped. */
  initial: ProgressPayload | null = START_PROGRESS,
): ProgressThrottle {
  let lastSent: ProgressPayload | null = initial;
  let lastSentAt = Number.NEGATIVE_INFINITY;
  let pending: ProgressPayload | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clearTimer(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function flush(): void {
    clearTimer();
    if (pending === null) return;
    send(pending);
    lastSent = pending;
    lastSentAt = now();
    pending = null;
  }

  return {
    update: (payload, immediate = false) => {
      if (lastSent !== null && samePayload(payload, lastSent)) {
        // Back to what the server already has (e.g. typed then backspaced): nothing to send.
        pending = null;
        clearTimer();
        return;
      }
      pending = payload;
      const wait = immediate ? 0 : lastSentAt + intervalMs - now();
      if (wait <= 0) flush();
      else timer ??= setTimeout(flush, wait);
    },
    dispose: () => {
      pending = null;
      clearTimer();
    },
  };
}
