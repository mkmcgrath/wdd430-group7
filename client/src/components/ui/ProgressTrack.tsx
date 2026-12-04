import { useId } from 'react';
import { cx } from '../../lib/cx';

const TONE_CLASSES = {
  self: 'bg-blue-700',
  opponent: 'bg-amber-700',
} as const satisfies Record<string, string>;

export type ProgressTrackTone = keyof typeof TONE_CLASSES;

export type ProgressTrackProps = {
  /** Visible label, e.g. the player's nickname. */
  label: string;
  /** Percent complete, 0–100. Out-of-range values are clamped. */
  value: number;
  /** Spoken value (NFR-A11Y-7), e.g. "Opponent: 45 percent, 62 words per minute". */
  valueText: string;
  tone?: ProgressTrackTone;
  className?: string;
};

export const clampPercent = (value: number): number =>
  Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value))) : 0;

export function ProgressTrack({
  label,
  value,
  valueText,
  tone = 'self',
  className,
}: ProgressTrackProps) {
  const labelId = useId();
  const percent = clampPercent(value);

  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <span id={labelId} className="text-sm font-medium text-slate-900">
        {label}
      </span>
      <div
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={valueText}
        className="h-3 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={cx('h-full transition-[width] duration-200', TONE_CLASSES[tone])}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
