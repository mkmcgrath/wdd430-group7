import { useEffect, useState } from 'react';

/**
 * The server's clock, estimated as `Date.now() + clockOffsetMs` (§8.2), re-read every
 * `intervalMs` so countdowns and timers re-render.
 */
export function useServerNow(clockOffsetMs: number, intervalMs: number): number {
  const [localNow, setLocalNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => {
      setLocalNow(Date.now());
    }, intervalMs);
    return () => {
      clearInterval(id);
    };
  }, [intervalMs]);

  return localNow + clockOffsetMs;
}

/** Whole seconds left until `deadline`, never negative: 2.1 s left shows as 3. */
export const secondsUntil = (deadline: number, now: number): number =>
  Math.max(0, Math.ceil((deadline - now) / 1000));

/** `m:ss`, e.g. 95 s → "1:35". */
export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
}
