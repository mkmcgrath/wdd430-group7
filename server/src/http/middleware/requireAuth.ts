import type { RequestHandler, Response } from 'express';
import type { ResolveSession, SessionIdentity } from '../../auth/session.js';
import { AppError } from '../errors.js';

/** `res.locals` after `requireAuth`: the logged-in user. */
export type AuthLocals = { user: SessionIdentity };

/** Response type for handlers that run after `requireAuth`. */
export type AuthedResponse<TBody = unknown, TLocals extends object = object> = Response<
  TBody,
  AuthLocals & TLocals
>;

export type RequireAuth = RequestHandler<
  Record<string, string>,
  unknown,
  unknown,
  unknown,
  AuthLocals
>;

/**
 * Guards routes marked **Required** in §13.2. Resolves the `kc_session` cookie with the same
 * resolver the Socket.IO server uses, puts the user in `res.locals.user`, or fails with 401.
 *
 * @example
 * router.get('/me/races', requireAuth, (_req, res: AuthedResponse) => {
 *   const { userId } = res.locals.user;
 * });
 */
export function createRequireAuth(resolveSession: ResolveSession): RequireAuth {
  return async (req, res, next) => {
    const identity = await resolveSession(req.headers.cookie);
    if (!identity) {
      next(new AppError('UNAUTHORIZED', 'You need to log in'));
      return;
    }
    res.locals.user = identity;
    next();
  };
}
