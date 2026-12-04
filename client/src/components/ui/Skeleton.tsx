import { cx } from '../../lib/cx';

export type SkeletonProps = {
  /** Give it the final content's size (e.g. `h-6 w-40`) so nothing shifts on load (NFR-PERF-2). */
  className: string;
};

/** Grey placeholder block. Pair it with a `Spinner` or `role="status"` text for screen readers. */
export function Skeleton({ className }: SkeletonProps) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded bg-slate-200', className)} />;
}
