import type { Express } from 'express';
import { createApp, type AppOptions } from '../app.js';
import type { AuthService } from '../auth/authService.js';
import { createLogger } from '../logger.js';

export const silentLogger = createLogger('silent');

const notConfigured = (): Promise<never> =>
  Promise.reject(new Error('authService not configured in this test'));

/** For tests that don't exercise auth. Every call fails (→ 500) so misuse is obvious. */
export const unusedAuthService: AuthService = {
  register: notConfigured,
  login: notConfigured,
  logout: notConfigured,
  getPublicUser: notConfigured,
};

/** App with test defaults; override any option per test. Defaults to "nobody is logged in". */
export const createTestApp = (overrides: Partial<AppOptions> = {}): Express =>
  createApp({
    logger: silentLogger,
    pingDb: () => Promise.resolve(),
    trustProxy: false,
    authService: unusedAuthService,
    resolveSession: () => Promise.resolve(null),
    secureCookies: false,
    ...overrides,
  });
