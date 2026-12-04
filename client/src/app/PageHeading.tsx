import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { cx } from '../lib/cx';

export type PageHeadingProps = { children: ReactNode; className?: string };

/**
 * The page's single `h1` (NFR-A11Y-1). After client-side navigation it takes focus, so screen
 * reader and keyboard users start at the new page's content (NFR-A11Y-11). On the first page
 * load (location key "default") focus stays where the browser put it.
 */
export function PageHeading({ children, className }: PageHeadingProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  const { key } = useLocation();

  useEffect(() => {
    if (key !== 'default') ref.current?.focus();
  }, [key]);

  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className={cx(
        'text-3xl font-bold tracking-tight text-slate-900 focus:outline-none',
        className,
      )}
    >
      {children}
    </h1>
  );
}
