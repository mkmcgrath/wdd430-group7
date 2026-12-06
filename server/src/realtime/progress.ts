import {
  MAX_PLAUSIBLE_WPM,
  PLAUSIBILITY_TOLERANCE_MS,
  wpm,
  type ProgressPayload,
} from '@keyclashr/shared';

/** Payload shape is parsed at the socket boundary; these checks depend on race state. */
export function validateProgress(
  next: ProgressPayload,
  previous: Readonly<ProgressPayload>,
  charCount: number,
  elapsedMs: number,
): 'invalid' | 'implausible' | null {
  if (
    elapsedMs < 0 ||
    next.position < 0 ||
    next.position > charCount ||
    next.totalKeystrokes < previous.totalKeystrokes ||
    next.errorKeystrokes < previous.errorKeystrokes ||
    next.position > next.totalKeystrokes - next.errorKeystrokes
  )
    return 'invalid';
  if (wpm(next.position, elapsedMs + PLAUSIBILITY_TOLERANCE_MS) > MAX_PLAUSIBLE_WPM)
    return 'implausible';
  return null;
}
