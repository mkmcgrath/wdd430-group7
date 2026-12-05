import type { ReactNode } from 'react';

export type LiveRegionProps = {
  /** `assertive` interrupts the screen reader; keep it for countdowns and race start/finish (NFR-A11Y-6). */
  politeness?: 'polite' | 'assertive';
  /** The announcement. Change it to announce; keep the region itself mounted. */
  children?: ReactNode;
  /** Most announcements have no visible counterpart. */
  visuallyHidden?: boolean;
};

/**
 * Screen-reader announcements. Render it once and keep it mounted, then change its content:
 * a region that mounts together with its text is often not read out.
 */
export function LiveRegion({
  politeness = 'polite',
  children,
  visuallyHidden = true,
}: LiveRegionProps) {
  return (
    <div
      aria-live={politeness}
      aria-atomic="true"
      className={visuallyHidden ? 'sr-only' : undefined}
    >
      {children}
    </div>
  );
}
