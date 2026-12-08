
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicUser } from '@keyclashr/shared';
import { createQueryClient } from '../../app/queryClient';
import { queryKeys } from '../../lib/queryKeys';
import { RegisterForm } from './RegisterForm';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function renderRegisterForm(onSuccess?: (user: PublicUser) => void) {
  const queryClient = createQueryClient();

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <RegisterForm onSuccess={onSuccess} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return queryClient;
}

function enterRegistrationDetails(confirm = 'password123') {
  fireEvent.change(screen.getByRole('textbox', { name: 'Username' }), {
    target: { value: 'bryson' },
  });

  fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), {
    target: { value: 'bryson@example.com' },
  });

  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'password123' },
  });

  fireEvent.change(screen.getByLabelText('Confirm password'), {
    target: { value: confirm },
  });
}

describe('RegisterForm', () => {
  it('shows validation errors for empty fields', () => {
    renderRegisterForm();

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Use 3-20 letters, numbers or underscores')).toBeTruthy();
    expect(screen.getByText('Enter a valid email address')).toBeTruthy();
    expect(screen.getByText('Password must be at least 8 characters')).toBeTruthy();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires the passwords to match', () => {
    renderRegisterForm();

    enterRegistrationDetails('differentPassword123');

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Passwords do not match')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates an account and updates the current user', async () => {
    const user: PublicUser = {
      id: '0b6c1b0e-4a9b-4d47-9a43-6f2b3c1d2e4f',
      username: 'bryson',
      createdAt: '2026-12-01T10:00:00.000Z',
    };

    const onSuccess = vi.fn<(user: PublicUser) => void>();
    const queryClient = renderRegisterForm(onSuccess);

    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(user), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    enterRegistrationDetails();

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(user);
    });

    expect(queryClient.getQueryData(queryKeys.me)).toEqual(user);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/register',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        body: JSON.stringify({
          username: 'bryson',
          email: 'bryson@example.com',
          password: 'password123',
        }),
      }),
    );
  });

  it('shows an error when the username is already taken', async () => {
    renderRegisterForm();

    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'CONFLICT',
            message: 'That username is taken',
            details: { field: 'username' },
          },
        }),
        {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    enterRegistrationDetails();

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('That username is taken')).toBeTruthy();
  });

  it('shows an error when the email is already registered', async () => {
    renderRegisterForm();

    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'CONFLICT',
            message: 'An account with that email already exists',
            details: { field: 'email' },
          },
        }),
        {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    enterRegistrationDetails();

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(
      await screen.findByText('An account with that email already exists'),
    ).toBeTruthy();
  });

  it('shows the rate limit message', async () => {
    renderRegisterForm();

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

    enterRegistrationDetails();

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    const alert = await screen.findByRole('alert');

    expect(alert.textContent).toBe('Too many attempts, try again in a minute');
  });
});
