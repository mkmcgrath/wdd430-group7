
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { PublicUser } from '@keyclashr/shared';
import { AppRoutes } from './AppRoutes';
import { createQueryClient } from './queryClient';
import { queryKeys } from '../lib/queryKeys';

const testUser: PublicUser = {
  id: '0b6c1b0e-4a9b-4d47-9a43-6f2b3c1d2e4f',
  username: 'bryson',
  createdAt: '2026-12-01T10:00:00.000Z',
};

function renderAt(path: string, authenticated = false) {
  const queryClient = createQueryClient();

  // Keep the session check fresh so tests don't make real network requests.
  queryClient.setQueryDefaults(queryKeys.me, {
    staleTime: 30_000,
    retry: false,
  });

  // Simulate either a guest or an authenticated visitor.
  queryClient.setQueryData(
    queryKeys.me,
    authenticated ? testUser : null,
  );

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AppRoutes', () => {
  it('renders the home page inside the layout landmarks', () => {
    renderAt('/');

    expect(screen.getByRole('banner')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByRole('contentinfo')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'KeyClashr' })).toBeTruthy();
    expect(document.title).toBe('KeyClashr');
  });

  it('has a skip link that targets the main landmark', () => {
    renderAt('/');

    const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skipLink.getAttribute('href')).toBe('#main');
    expect(screen.getByRole('main').id).toBe('main');
  });

  it('shows the guest header links', () => {
    renderAt('/');

    expect(screen.getByRole('link', { name: 'KeyClashr' }).getAttribute('href')).toBe('/');
    expect(screen.getByRole('link', { name: 'Practice' }).getAttribute('href')).toBe('/practice');
    expect(screen.getByRole('link', { name: 'Log in' }).getAttribute('href')).toBe('/login');
    expect(screen.getByRole('link', { name: 'Sign up' }).getAttribute('href')).toBe('/register');
  });

  it.each([
    ['/practice', 'Solo practice', 'Practice · KeyClashr'],
    ['/r/abcd23', 'Room ABCD23', 'Room ABCD23 · KeyClashr'],
    ['/races/0b6c1b0e-4a9b-4d47-9a43-6f2b3c1d2e4f', 'Race result', 'Race result · KeyClashr'],
    ['/stats', 'Your stats', 'Stats · KeyClashr'],
    ['/login', 'Log in', 'Log in · KeyClashr'],
    ['/register', 'Create an account', 'Sign up · KeyClashr'],
    ['/no/such/page', 'Page not found', 'Page not found · KeyClashr'],
  ])('lazy-loads %s', async (path, heading, title) => {
    // Stats is protected, so this test must simulate a logged-in visitor.
    renderAt(path, path === '/stats');

    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy();
    expect(document.title).toBe(title);
  });

  it('links home from the 404 page', async () => {
    renderAt('/nope');

    const homeLink = await screen.findByRole('link', { name: 'Go home' });
    expect(homeLink.getAttribute('href')).toBe('/');
  });

  it('marks the current nav link and moves focus to the new h1 after navigating', async () => {
    renderAt('/');

    const homeHeading = screen.getByRole('heading', { level: 1 });
    expect(document.activeElement).not.toBe(homeHeading);

    fireEvent.click(screen.getByRole('link', { name: 'Practice' }));

    const heading = await screen.findByRole('heading', { level: 1, name: 'Solo practice' });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole('link', { name: 'Practice' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });
});
