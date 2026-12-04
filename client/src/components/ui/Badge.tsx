import type { ComponentProps } from 'react';
import { cx } from '../../lib/cx';

const TONE_CLASSES = {
  neutral: 'bg-slate-100 text-slate-800',
  info: 'bg-blue-100 text-blue-800',
  success: 'bg-green-100 text-green-800',
  warning: 'bg-amber-100 text-amber-900',
  danger: 'bg-red-100 text-red-800',
} as const satisfies Record<string, string>;

export type BadgeTone = keyof typeof TONE_CLASSES;

export type BadgeProps = ComponentProps<'span'> & { tone?: BadgeTone };

/** Short status label. The text carries the meaning; colour only reinforces it. */
export function Badge({ tone = 'neutral', className, ...rest }: BadgeProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-medium',
        TONE_CLASSES[tone],
        className,
      )}
      {...rest}
    />
  );
}
