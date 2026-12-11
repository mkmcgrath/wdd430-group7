import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from './queryClient';
import { Header } from './Header';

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
  return <div data-testid="location">{location.pathname}</div>;
}

function renderHeader(initialEntry = '/') {
  const queryClient = createQueryClient();

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Header />
        <LocationDisplay />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return queryClient;
}

describe('Header', () => {
  it('shows guest navigation when nobody is logged in', async () => {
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

    renderHeader();

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign up' })).toBeTruthy();

    expect(screen.queryByRole('link', { name: 'Stats' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull();
  });

  it('shows signed-in navigation when a user is logged in', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(user), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderHeader();

    expect(await screen.findByText('bryson')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Stats' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();

    expect(screen.queryByRole('link', { name: 'Log in' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Sign up' })).toBeNull();
  });

  it('logs out and returns the user to the homepage', async () => {
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method === 'POST') {
        return Promise.resolve(new Response(null, { status: 204 }));
      }

      return Promise.resolve(
        new Response(JSON.stringify(user), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    renderHeader('/stats');

    expect(await screen.findByText('bryson')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/auth/logout',
        expect.objectContaining({
          method: 'POST',
        }),
      );
    });

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeTruthy();

    // The header updates from the cache before the navigation lands, so wait for the URL too.
    await waitFor(() => {
      expect(screen.getByTestId('location').textContent).toBe('/');
    });
    expect(screen.queryByText('bryson')).toBeNull();
  });

  it('displays an error when logout fails', async () => {
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: {
                code: 'INTERNAL_ERROR',
                message: 'Unable to log out',
              },
            }),
            {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }

      return Promise.resolve(
        new Response(JSON.stringify(user), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    renderHeader();

    expect(await screen.findByText('bryson')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

    const alert = await screen.findByRole('alert');

    expect(alert.textContent).toBe('Something went wrong on the server. Please try again.');
  });
});
