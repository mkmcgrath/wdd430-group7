import { useEffect, useRef, useState } from 'react';

/** How much of the element must be on screen before it counts as seen. */
const VISIBLE_FRACTION = 0.1;

/**
 * `true` once a meaningful part (10%) of the element has been on screen, and from then on.
 * Lets heavy content (the Recharts drawings) wait until someone can see it, so charts below the
 * fold cost nothing on load (NFR-PERF-1): on a mid-range phone one Recharts chart is a few
 * hundred ms of main-thread work. Without `IntersectionObserver` (old browsers, jsdom) it is
 * `true` straight away.
 */
export function useInViewport<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    const element = ref.current;
    if (seen || !element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.intersectionRatio >= VISIBLE_FRACTION)) setSeen(true);
      },
      { threshold: VISIBLE_FRACTION },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [seen]);

  return { ref, seen };
}
