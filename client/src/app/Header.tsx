
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Link, NavLink, useNavigate } from 'react-router';

import { Button, buttonClasses } from '../components/ui/Button';
import { useCurrentUser } from '../features/auth/useCurrentUser';
import { apiClient, isApiClientError } from '../lib/apiClient';
import { queryKeys } from '../lib/queryKeys';
import { cx } from '../lib/cx';

const navLinkClasses = ({ isActive }: { isActive: boolean }): string =>
  cx(
    'rounded px-1 py-0.5 font-medium hover:text-blue-800 hover:underline',
    isActive ? 'text-blue-800 underline underline-offset-4' : 'text-slate-700',
  );

export function Header() {
  const { data: user, isPending } = useCurrentUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const logoutMutation = useMutation({
    mutationFn: () =>
      apiClient('/auth/logout', {
        method: 'POST',
        schema: z.undefined(),
      }),

    onSuccess: () => {
      queryClient.setQueryData(queryKeys.me, null);

      queryClient.removeQueries({ queryKey: queryKeys.statsRoot });
      queryClient.removeQueries({ queryKey: queryKeys.myRacesRoot });

      void navigate('/');
    },
  });

  const logoutError = logoutMutation.error
    ? isApiClientError(logoutMutation.error)
      ? logoutMutation.error.message
      : 'Unable to log out. Please try again.'
    : null;

  return (
    <header className="border-b border-slate-200">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:gap-x-6"
      >
        <Link to="/" className="rounded text-xl font-bold tracking-tight text-slate-900">
          KeyClashr
        </Link>

        <ul className="flex flex-1 items-center gap-4">
          <li>
            <NavLink to="/practice" className={navLinkClasses}>
              Practice
            </NavLink>
          </li>

          {!isPending && user && (
            <li>
              <NavLink to="/stats" className={navLinkClasses}>
                Stats
              </NavLink>
            </li>
          )}
        </ul>

        {!isPending && (
          <ul className="flex items-center gap-3">
            {user ? (
              <>
                <li className="text-sm font-medium text-slate-700">
                  {user.username}
                </li>
                <li>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={logoutMutation.isPending}
                    onClick={() => {
                      logoutMutation.mutate();
                    }}
                  >
                    {logoutMutation.isPending ? 'Logging out...' : 'Log out'}
                  </Button>
                </li>
              </>
            ) : (
              <>
                <li>
                  <NavLink to="/login" className={navLinkClasses}>
                    Log in
                  </NavLink>
                </li>
                <li>
                  <Link to="/register" className={buttonClasses({ size: 'sm' })}>
                    Sign up
                  </Link>
                </li>
              </>
            )}
          </ul>
        )}
      </nav>

      {logoutError && (
        <p role="alert" className="mx-auto max-w-5xl px-4 pb-2 text-sm text-red-700">
          {logoutError}
        </p>
      )}
    </header>
  );
}
