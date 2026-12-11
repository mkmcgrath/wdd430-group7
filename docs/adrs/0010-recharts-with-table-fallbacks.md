# 0010. Recharts with table fallbacks for data viz

- **Status:** Accepted
- **Date:** 2026-12-11
- **Task:** T-C-1
- **SRS:** §10, §15.4, §15.5, FR-STATS-7, NFR-A11Y-10, NFR-PERF-3

## Context

KeyClashr draws a WPM-over-time chart after every race (duel results, practice results and the
saved race page), and T-C-3 adds the stats dashboard (WPM trend, accuracy trend, duel outcomes).
Data visualisation is one of the "advanced features" the rubric grades. The charts must be
accessible (a table alternative and a text summary for every chart), must not slow down the
home page (initial JS for `/` ≤ 200 KB gzipped), and must not shift the layout as they load.
We have a few days, so the library has to be quick to learn and work with React 19.

## Options considered

1. **Recharts:** declarative React components that render SVG, with line, bar and pie charts
   built in. Easy to learn and typed. Cost: about 115 KB gzipped (measured), and the SVG isn't accessible
   on its own.
2. **Chart.js (with `react-chartjs-2`):** small and fast, but it draws on a `<canvas>`, which
   screen readers can't read at all, and it's configured imperatively rather than in JSX.
3. **D3 or Visx:** full control and small per-chart cost, but much more code per chart (axes,
   scales, legends, tooltips by hand). Too slow to build in our timeline.

## Decision

Use **Recharts**, always inside the generic `ChartWithTable<T>` (`client/src/components/ui/`).
`ChartWithTable` takes one `T[]` and renders a `<figure>` with a `<figcaption>`, a text
summary, and a **View as table** toggle that swaps the chart for a `<table>` built from the
same rows. The chart itself is passed in as a `renderChart` function, so `ChartWithTable`
never imports Recharts.

- **Lazy loading:** every Recharts component lives in a file that is only reached through
  `React.lazy` (for example `features/race/wpm/WpmLineChart.tsx`), so Recharts sits in its
  own chunk that loads when a chart is first shown, not with the page or the main bundle.
- **Accessibility:** the drawn SVG is `aria-hidden` and Recharts' keyboard layer is off.
  Assistive tech gets the summary and the table instead, which hold the same data. The
  scrollable table is a focusable, labelled region. Lines differ by colour **and** dash
  pattern, with colours over 3:1 contrast on white.
- **Layout:** the chart area has a fixed height that is reserved before the chunk arrives
  (a skeleton fills it), so loading the chart causes no layout shift. Animations are off,
  which also covers `prefers-reduced-motion`.

## Consequences

- Charts are quick to add: T-C-3 only writes a Recharts component and a column list per chart.
- The Recharts chunk is large (116 KB gzipped in the T-C-1 build; the main bundle is 126 KB), but only pages that show a chart
  download it, and only once the chart is on screen. Check the build output when adding charts
  so nothing imports Recharts from a non-lazy file.
- `npm` also installs Recharts' peer `react-is` (already in the tree through Testing Library).
- Tooltips are mouse-only. Keyboard and screen reader users read the table instead.
- Revisit if Lighthouse performance on `/stats` drops below 90 because of the chart chunk.
