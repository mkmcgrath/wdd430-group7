
import { Navigate, Outlet, useLocation } from 'react-router';

import { ErrorState } from '../../components/ui/ErrorState';
import { Spinner } from '../../components/ui/Spinner';
import { useCurrentUser } from './useCurrentUser';

export function RequireAuth() {
  const { data: user, isPending, isError, error, refetch } = useCurrentUser();
  const location = useLocation();

  if (isPending) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <Spinner label="Checking your session" />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Unable to verify your session"
        message={
          error instanceof Error
            ? error.message
            : 'Something went wrong. Please try again.'
        }
        onRetry={() => void refetch()}
        retryLabel="Try again"
      />
    );
  }

  if (!user) {
    const next = `${location.pathname}${location.search}${location.hash}`;

    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(next)}`}
        replace
      />
    );
  }

  return <Outlet />;
}
