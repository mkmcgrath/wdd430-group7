import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Spinner } from '../components/ui/Spinner';
import { ErrorBoundary } from './ErrorBoundary';
import { Header } from './Header';

/** Shell for every route: skip link, header, main landmark and footer (NFR-A11Y-1). */
export function Layout() {
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only rounded-md bg-white px-4 py-2 font-medium text-blue-800 shadow focus:not-sr-only focus:absolute focus:px-4 focus:py-2 focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to main content
      </a>
      <Header />
      {/* At least a screen tall, so the footer starts below the fold and content loading in
          can't push it down in view (NFR-PERF-2, CLS). */}
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto min-h-dvh w-full max-w-5xl flex-1 px-4 py-8 focus:outline-none"
      >
        {/* Keyed by path: a crash on one page is cleared by navigating to another (FR-UI-2). */}
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<RouteFallback />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="border-t border-slate-200">
        <p className="mx-auto max-w-5xl px-4 py-4 text-sm text-slate-600">
          KeyClashr · real-time 1v1 typing races
        </p>
      </footer>
    </div>
  );
}

/** Shown while a lazy route's chunk downloads. Reserves height so the footer doesn't jump. */
function RouteFallback() {
  return (
    <div className="flex min-h-64 items-center justify-center">
      <Spinner label="Loading page" />
    </div>
  );
}
