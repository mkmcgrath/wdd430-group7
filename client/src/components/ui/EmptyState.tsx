import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';

export type EmptyStateProps = {
  title: string;
  description?: ReactNode;
  /** Optional call to action, e.g. a link to start a race. */
  action?: ReactNode;
  /** Pick the level that fits the page outline. */
  headingLevel?: 'h2' | 'h3';
  className?: string;
};

export function EmptyState({
  title,
  description,
  action,
  headingLevel: Heading = 'h2',
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cx(
        'flex flex-col items-center gap-3 rounded-lg border border-dashed border-slate-300 p-8 text-center',
        className,
      )}
    >
      <Heading className="text-lg font-semibold text-slate-900">{title}</Heading>
      {description && <p className="max-w-prose text-slate-600">{description}</p>}
      {action}
    </div>
  );
}
