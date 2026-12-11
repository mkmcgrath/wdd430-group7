import { cleanup, configure } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, vi } from 'vitest';

// Lazy routes are transformed on first import, which can take over a second when the whole
// suite runs in parallel (or on a slow CI runner), so give `findBy*`/`waitFor` 3 s, not 1 s.
configure({ asyncUtilTimeout: 3000 });

// Recharts is heavy to load in every worker, and page tests check the chart's summary and
// table (`ChartWithTable`), not the SVG. Stub the drawing everywhere; `RaceWpmChart.test.tsx`
// calls `vi.unmock` to test the real Recharts chart.
vi.mock('../features/race/wpm/WpmLineChart', () => ({
  default: () => createElement('div', { 'data-testid': 'wpm-line-chart-stub' }),
}));

// Vitest globals are off, so Testing Library can't register its own cleanup.
afterEach(() => {
  cleanup();
});
