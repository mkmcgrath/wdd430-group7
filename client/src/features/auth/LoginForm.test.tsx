
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicUser } from '@keyclashr/shared';
import { createQueryClient } from '../../app/queryClient';
import { queryKeys } from '../../lib/queryKeys';
import { LoginForm } from './LoginForm';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function renderLoginForm(onSuccess?: (user: PublicUser) => void) {
  const queryClient = createQueryClient();

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LoginForm onSuccess={onSuccess} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return queryClient;
}

function enterCredentials() {
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Username or email' }),
    { target: { value: 'bryson' } },
  );

  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'password123' },
  });
}

describe('LoginForm', () => {
  it('shows validation errors for empty fields', () => {
    renderLoginForm();

    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(screen.getByText('Enter your username or email')).toBeTruthy();
    expect(screen.getByText('Enter your password')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logs in successfully and updates the current user', async () => {
    const user: PublicUser = {
      id: '0b6c1b0e-4a9b-4d47-9a43-6f2b3c1d2e4f',
      username: 'bryson',
      createdAt: '2026-12-01T10:00:00.000Z',
    };

    const onSuccess = vi.fn<(user: PublicUser) => void>();
    const queryClient = renderLoginForm(onSuccess);

    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(user), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    enterCredentials();

    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(user);
    });

    expect(queryClient.getQueryData(queryKeys.me)).toEqual(user);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/login',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
      }),
    );
  });

  it('shows a generic error for invalid credentials', async () => {
    renderLoginForm();

    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Invalid username/email or password',
          },
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    enterCredentials();

    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

    const alert = await screen.findByRole('alert');

    expect(alert.textContent).toBe('Invalid username/email or password');
  });

  it('shows the rate limit message when too many attempts are made', async () => {
    renderLoginForm();

    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many attempts, try again in a minute',
          },
        }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    enterCredentials();

    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

    const alert = await screen.findByRole('alert');

    expect(alert.textContent).toBe('Too many attempts, try again in a minute');
  });
});
