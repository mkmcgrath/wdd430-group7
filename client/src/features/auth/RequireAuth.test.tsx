
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RequireAuth } from './RequireAuth';
import { queryKeys } from '../../lib/queryKeys';

const fetchMock = vi.fn<typeof fetch>();

const user = {
  id: '0b6c1b0e-4a9b-4d47-9a43-6f2b3c1d2e4f',
  username: 'bryson',
  createdAt: '2026-12-01T10:00:00.000Z',
};

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function LocationDisplay() {
  const location = useLocation();

  return (
    <div data-testid="location">
      {location.pathname}{location.search}
    </div>
  );
}

function renderProtectedRoute(initialUser?: typeof user) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 30_000,
      },
    },
  });

  if (initialUser) {
    queryClient.setQueryData(queryKeys.me, initialUser);
  }

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/stats']}>
        <Routes>
          <Route
            path="/login"
            element={
              <>
                <h1>Login page</h1>
                <LocationDisplay />
              </>
            }
          />

          <Route element={<RequireAuth />}>
            <Route
              path="/stats"
              element={<h1>Protected stats content</h1>}
            />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return queryClient;
}

describe('RequireAuth', () => {
  it('redirects guests to the login page with the next parameter', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Not logged in',
          },
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    renderProtectedRoute();

    expect(await screen.findByRole('heading', {
      name: 'Login page',
    })).toBeTruthy();

    expect(screen.getByTestId('location').textContent).toBe(
      '/login?next=%2Fstats',
    );

    expect(screen.queryByText('Protected stats content')).toBeNull();
  });

  it('allows authenticated users to access protected content', async () => {
    renderProtectedRoute(user);

    expect(await screen.findByRole('heading', {
      name: 'Protected stats content',
    })).toBeTruthy();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows a loading indicator while checking authentication', () => {
    fetchMock.mockReturnValue(new Promise<Response>(() => {}));

    renderProtectedRoute();

    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByText('Protected stats content')).toBeNull();
  });

  it('allows guests to retry when session verification fails', async () => {
    fetchMock
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(user), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    renderProtectedRoute();

    expect(await screen.findByRole('alert')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', {
      name: 'Try again',
    }));

    expect(await screen.findByRole('heading', {
      name: 'Protected stats content',
    })).toBeTruthy();
  });
});
