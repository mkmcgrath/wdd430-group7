/** WPM is stored as a float and shown as an integer (§7.2). */
export const formatWpm = (wpm: number): string => String(Math.round(wpm));

/** Accuracy is stored 0–1 and shown as a percentage with 1 decimal (§7.2). */
export const formatAccuracy = (accuracy: number): string => `${(accuracy * 100).toFixed(1)}%`;

/** Race time in seconds with 1 decimal (FR-RES-1). */
export const formatDuration = (durationMs: number): string => `${(durationMs / 1000).toFixed(1)} s`;
