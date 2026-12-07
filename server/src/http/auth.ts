import {
  AUTH_RATE_LIMIT_PER_MIN,
  loginInputSchema,
  registerInputSchema,
  type PublicUser,
} from '@keyclashr/shared';
import { Router } from 'express';
import type { AuthService } from '../auth/authService.js';
import { clearSessionCookie, setSessionCookie } from '../auth/cookie.js';
import { AppError } from './errors.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import type { AuthedResponse, RequireAuth } from './middleware/requireAuth.js';
import { validate, type ValidatedResponse } from './middleware/validate.js';

export type AuthRouterDeps = {
  auth: AuthService;
  requireAuth: RequireAuth;
  /** `Secure` cookie flag: true in production (§13.1). */
  secureCookies: boolean;
};

const registerSchemas = { body: registerInputSchema };
const loginSchemas = { body: loginInputSchema };

const TOO_MANY_ATTEMPTS = 'Too many attempts, try again in a minute';

/** `/auth/*` routes (§13.2, FR-AUTH-*). Mounted under `/api/v1`. */
export function createAuthRouter({ auth, requireAuth, secureCookies }: AuthRouterDeps): Router {
  const router = Router();
  // NFR-SEC-3: 10 requests/min/IP on each of register and login. The limiter runs before
  // validation so malformed attempts count too.
  const registerLimiter = createRateLimiter(AUTH_RATE_LIMIT_PER_MIN, TOO_MANY_ATTEMPTS);
  const loginLimiter = createRateLimiter(AUTH_RATE_LIMIT_PER_MIN, TOO_MANY_ATTEMPTS);

  router.post(
    '/auth/register',
    registerLimiter,
    validate(registerSchemas),
    async (_req, res: ValidatedResponse<typeof registerSchemas, PublicUser>) => {
      const { user, token } = await auth.register(res.locals.validated.body);
      setSessionCookie(res, token, secureCookies);
      res.status(201).json(user);
    },
  );

  router.post(
    '/auth/login',
    loginLimiter,
    validate(loginSchemas),
    async (_req, res: ValidatedResponse<typeof loginSchemas, PublicUser>) => {
      const { user, token } = await auth.login(res.locals.validated.body);
      setSessionCookie(res, token, secureCookies);
      res.status(200).json(user);
    },
  );

  // No-op without a session (§13.2): always 204 and a cleared cookie.
  router.post('/auth/logout', async (req, res) => {
    await auth.logout(req.headers.cookie);
    clearSessionCookie(res, secureCookies);
    res.status(204).end();
  });

  router.get('/auth/me', requireAuth, async (_req, res: AuthedResponse<PublicUser>) => {
    const user = await auth.getPublicUser(res.locals.user.userId);
    // The session outlived its user (deleted account): treat as logged out.
    if (!user) throw new AppError('UNAUTHORIZED', 'You need to log in');
    res.status(200).json(user);
  });

  return router;
}
