import { cx } from '../../lib/cx';
import { Button } from './Button';

export type ErrorStateProps = {
  title?: string;
  message: string;
  /** FR-UI-1: every error state offers a retry. */
  onRetry: () => void;
  retryLabel?: string;
  headingLevel?: 'h2' | 'h3';
  className?: string;
};

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Retry',
  headingLevel: Heading = 'h2',
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cx(
        'flex flex-col items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-8 text-center',
        className,
      )}
    >
      <Heading className="text-lg font-semibold text-red-800">{title}</Heading>
      <p className="max-w-prose text-slate-800">{message}</p>
      <Button variant="secondary" onClick={onRetry}>
        {retryLabel}
      </Button>
    </div>
  );
}
