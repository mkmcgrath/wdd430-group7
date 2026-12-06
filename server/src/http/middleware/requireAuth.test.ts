import { apiErrorSchema } from '@keyclashr/shared';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { ResolveSession } from '../../auth/session.js';
import { silentLogger } from '../../test/helpers.js';
import { createErrorHandler } from './errorHandler.js';
import { createRequireAuth, type AuthedResponse } from './requireAuth.js';

function appWith(resolveSession: ResolveSession) {
  const app = express();
  app.get('/private', createRequireAuth(resolveSession), (_req, res: AuthedResponse) => {
    res.json(res.locals.user);
  });
  app.use(createErrorHandler(silentLogger));
  return app;
}

describe('requireAuth', () => {
  it('passes the cookie header to the resolver and exposes the user', async () => {
    const resolve = vi.fn<ResolveSession>(() => Promise.resolve({ userId: 'u1', username: 'kim' }));
    const res = await request(appWith(resolve)).get('/private').set('Cookie', 'kc_session=abc');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId: 'u1', username: 'kim' });
    expect(resolve).toHaveBeenCalledWith('kc_session=abc');
  });

  it('answers 401 UNAUTHORIZED when there is no valid session', async () => {
    const res = await request(appWith(() => Promise.resolve(null))).get('/private');
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('answers 500 (not a crash) when the resolver throws', async () => {
    const res = await request(appWith(() => Promise.reject(new Error('db down')))).get('/private');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('db down');
  });
});
