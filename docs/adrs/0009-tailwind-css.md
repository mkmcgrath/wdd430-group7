# 0009. Tailwind CSS

- **Status:** Accepted
- **Date:** 2026-11-21 (agreed in the SRS v1.0 baseline; written up 2026-12-14)
- **Task:** T-F-5
- **SRS:** §10, §15.6, §16.1, §16.3

## Context

Three people build pages in parallel and need them to look like one app. We must meet WCAG 2.1 AA
(contrast, visible focus, reduced motion), score ≥ 90 in Lighthouse on mobile, and ship a strict
Content-Security-Policy. There is no designer and little time.

## Options considered

1. **Tailwind CSS v4 (`@tailwindcss/vite`):** utility classes with a shared scale for spacing,
   colour and type, so pages stay consistent without a style guide. Only the classes used end up
   in the CSS. Long `className` strings.
2. **CSS Modules:** scoped plain CSS, no new syntax, but every person invents their own spacing
   and colours, and consistency needs discipline we don't have time for.
3. **A component library (MUI, Chakra, shadcn/ui):** fast to start, but heavy bundles (MUI) or
   runtime CSS-in-JS that fights a strict CSP, and it hides the accessibility work we're graded on.

## Decision

Option 1, with no other CSS framework or component library. We build our own small set of
presentational components in `client/src/components/ui` (Button, TextField, Card, Badge,
ProgressTrack, Spinner, Skeleton, EmptyState, ErrorState, ChartWithTable, VisuallyHidden) on top
of Tailwind utilities. Tailwind v4 needs no `tailwind.config.js`; the entry is
`@import 'tailwindcss'` in `client/src/styles/index.css`.

## Consequences

- One static CSS file, no runtime styling, so the CSP can be `style-src 'self'` with no
  `'unsafe-inline'`.
- Small CSS: only used classes are generated.
- Accessibility details (focus rings, `motion-reduce:` variants, contrast) are explicit in the
  markup and reviewed in our own components.
- Markup gets verbose; repeated patterns go into the `components/ui` set instead of being copied.
