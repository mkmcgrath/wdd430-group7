import { cx } from '../../lib/cx';
import { VisuallyHidden } from './VisuallyHidden';

export type SpinnerProps = {
  /** Announced to screen readers. */
  label?: string;
  className?: string;
};

export function Spinner({ label = 'Loading', className }: SpinnerProps) {
  return (
    <span role="status" className={cx('inline-flex items-center', className)}>
      <span
        aria-hidden="true"
        className="size-6 animate-spin rounded-full border-[3px] border-slate-300 border-t-blue-700"
      />
      <VisuallyHidden>{label}</VisuallyHidden>
    </span>
  );
}
