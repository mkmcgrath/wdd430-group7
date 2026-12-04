import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, buttonClasses } from '../components/ui/Button';

type ErrorBoundaryProps = { children: ReactNode };
type ErrorBoundaryState = { hasError: boolean };

/**
 * FR-UI-2: a render error shows "Something went wrong" with Reload and Home, never a white
 * screen. The layout keys one of these by pathname, so navigating away clears the error.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  override render(): ReactNode {
    return this.state.hasError ? <ErrorFallback /> : this.props.children;
  }
}

function ErrorFallback() {
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center"
    >
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="text-slate-700">
        An unexpected error stopped this page from loading. Reloading usually fixes it.
      </p>
      <div className="flex gap-3">
        <Button
          onClick={() => {
            window.location.reload();
          }}
        >
          Reload
        </Button>
        {/* A full page load, so this also works when the router itself has failed. */}
        <a href="/" className={buttonClasses({ variant: 'secondary' })}>
          Home
        </a>
      </div>
    </div>
  );
}
