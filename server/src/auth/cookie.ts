import { SESSION_COOKIE_NAME } from '@keyclashr/shared';
import type { CookieOptions, Response } from 'express';

/** Sessions last 30 days (§13.1 `Max-Age`). */
export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** §13.1: HttpOnly; SameSite=Lax; Secure in production; Path=/. */
const baseOptions = (secure: boolean): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure,
  path: '/',
});

export function setSessionCookie(res: Response, token: string, secure: boolean): void {
  res.cookie(SESSION_COOKIE_NAME, token, { ...baseOptions(secure), maxAge: SESSION_MAX_AGE_MS });
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(SESSION_COOKIE_NAME, baseOptions(secure));
}
