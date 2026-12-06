import { randomBytes } from 'node:crypto';
import { apiErrorSchema, publicUserSchema, SESSION_COOKIE_NAME } from '@keyclashr/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createAuthService, hashSessionToken } from '../auth/authService.js';
import { createSessionResolver } from '../auth/session.js';
import { createPrisma } from '../db/prisma.js';
import { createTestApp } from '../test/helpers.js';

// Needs a migrated Postgres (§17.2): `docker compose up -d db && npm run db:deploy`.
// Skipped when DATABASE_URL isn't set (no .env); CI always sets it.
const databaseUrl = process.env.DATABASE_URL;

/** Unique per run so tests never collide with seed data or earlier runs. */
const uniqueName = (): string => `t_${randomBytes(6).toString('hex')}`;

const setCookies = (res: request.Response): string[] => {
  const raw: unknown = res.headers['set-cookie'];
  return Array.isArray(raw) ? raw.filter((c): c is string => typeof c === 'string') : [];
};

const sessionCookie = (res: request.Response): string | undefined =>
  setCookies(res).find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));

/** `kc_session=<token>`, ready for a `Cookie` header. */
const cookiePair = (res: request.Response): string => {
  const cookie = sessionCookie(res);
  if (!cookie) throw new Error('response set no session cookie');
  return cookie.split(';')[0] ?? '';
};

describe.skipIf(databaseUrl === undefined)('auth routes (real Postgres)', () => {
  const prisma = createPrisma(databaseUrl ?? '');
  const resolveSession = createSessionResolver(prisma);
  const createdUsernames: string[] = [];

  afterAll(async () => {
    // Sessions cascade with their user.
    await prisma.user.deleteMany({
      where: { usernameNormalized: { in: createdUsernames.map((u) => u.toLowerCase()) } },
    });
    await prisma.$disconnect();
  });

  /** A fresh app per call, so each test gets its own rate-limit counters. */
  const makeApp = (secureCookies = false): Express =>
    createTestApp({
      authService: createAuthService(prisma, { bcryptCost: 4 }),
      resolveSession,
      secureCookies,
    });

  async function register(app: Express, overrides: Record<string, string> = {}) {
    const username = overrides.username ?? uniqueName();
    createdUsernames.push(username);
    const body = {
      username,
      email: `${username.toLowerCase()}@example.com`,
      password: 'correct horse',
      ...overrides,
    };
    return { body, res: await request(app).post('/api/v1/auth/register').send(body) };
  }

  describe('POST /auth/register', () => {
    it('creates the user, returns 201 PublicUser and sets the session cookie (§13.1)', async () => {
      const app = makeApp();
      const { body, res } = await register(app);
      expect(res.status).toBe(201);
      const user = publicUserSchema.parse(res.body);
      expect(user.username).toBe(body.username);
      expect(res.body).toEqual(user); // exactly id, username, createdAt: no password hash

      const cookie = sessionCookie(res) ?? '';
      expect(cookie).toMatch(/^kc_session=[A-Za-z0-9_-]{43};/);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/');
      expect(cookie).toContain('Max-Age=2592000');
      expect(cookie).not.toContain('Secure');
    });

    it('stores a bcrypt hash and only the SHA-256 of the session token (NFR-SEC-2)', async () => {
      const app = makeApp();
      const { body, res } = await register(app);
      const token = cookiePair(res).slice(SESSION_COOKIE_NAME.length + 1);
      const row = await prisma.user.findUniqueOrThrow({
        where: { usernameNormalized: body.username.toLowerCase() },
        include: { sessions: true },
      });
      expect(row.passwordHash).toMatch(/^\$2[aby]\$/);
      expect(row.passwordHash).not.toContain(body.password);
      expect(row.sessions).toHaveLength(1);
      expect(row.sessions[0]?.tokenHash).toBe(hashSessionToken(token));
      expect(row.sessions[0]?.tokenHash).not.toBe(token);
    });

    it('marks the cookie Secure in production', async () => {
      const { res } = await register(makeApp(true));
      expect(sessionCookie(res)).toContain('Secure');
    });

    it('lowercases the stored email', async () => {
      const username = uniqueName();
      const { res } = await register(makeApp(), { username, email: `${username}@EXAMPLE.com` });
      expect(res.status).toBe(201);
      const row = await prisma.user.findUniqueOrThrow({
        where: { usernameNormalized: username },
      });
      expect(row.email).toBe(`${username}@example.com`);
    });

    it('rejects a username taken in any letter case with 409 field=username', async () => {
      const app = makeApp();
      const { body } = await register(app);
      const { res } = await register(app, {
        username: body.username.toUpperCase(),
        email: `other_${body.email}`,
      });
      expect(res.status).toBe(409);
      const error = apiErrorSchema.parse(res.body).error;
      expect(error.code).toBe('CONFLICT');
      expect(error.details).toEqual({ field: 'username' });
    });

    it('rejects a taken email with 409 field=email', async () => {
      const app = makeApp();
      const { body } = await register(app);
      const { res } = await register(app, { email: body.email.toUpperCase() });
      expect(res.status).toBe(409);
      expect(apiErrorSchema.parse(res.body).error.details).toEqual({ field: 'email' });
    });

    it('turns a concurrent duplicate register into 409, not 500', async () => {
      const app = makeApp();
      const username = uniqueName();
      createdUsernames.push(username);
      const body = { username, email: `${username}@example.com`, password: 'correct horse' };
      const results = await Promise.all([
        request(app).post('/api/v1/auth/register').send(body),
        request(app).post('/api/v1/auth/register').send(body),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it.each([
      ['username', { username: 'ab' }],
      ['username', { username: 'has space' }],
      ['email', { email: 'not-an-email' }],
      ['password', { password: 'short' }],
      ['password', { password: 'x'.repeat(73) }],
    ])('rejects an invalid %s with 400 VALIDATION_ERROR', async (field, overrides) => {
      const { res } = await register(makeApp(), overrides);
      expect(res.status).toBe(400);
      const error = apiErrorSchema.parse(res.body).error;
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.details).toEqual({ field });
    });

    it('rejects a non-JSON body with 415', async () => {
      const res = await request(makeApp())
        .post('/api/v1/auth/register')
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .send('username=abc');
      expect(res.status).toBe(415);
    });
  });

  describe('POST /auth/login', () => {
    it('logs in by username in any letter case', async () => {
      const app = makeApp();
      const { body } = await register(app);
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: body.username.toUpperCase(), password: body.password });
      expect(res.status).toBe(200);
      expect(publicUserSchema.parse(res.body).username).toBe(body.username);
      expect(sessionCookie(res)).toBeDefined();
    });

    it('logs in by email in any letter case', async () => {
      const app = makeApp();
      const { body } = await register(app);
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: ` ${body.email.toUpperCase()} `, password: body.password });
      expect(res.status).toBe(200);
    });

    it('gives the same generic 401 for a wrong password and an unknown user (NFR-SEC-1)', async () => {
      const app = makeApp();
      const { body } = await register(app);
      const wrongPassword = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: body.username, password: 'wrong password' });
      const unknownUser = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: uniqueName(), password: body.password });

      for (const res of [wrongPassword, unknownUser]) {
        expect(res.status).toBe(401);
        expect(sessionCookie(res)).toBeUndefined();
      }
      expect(wrongPassword.body).toEqual(unknownUser.body);
      expect(apiErrorSchema.parse(wrongPassword.body).error.code).toBe('UNAUTHORIZED');
    });

    it('rejects an empty identifier with 400', async () => {
      const res = await request(makeApp())
        .post('/api/v1/auth/login')
        .send({ identifier: '', password: 'x' });
      expect(res.status).toBe(400);
    });
  });

  describe('sessions: /auth/me and /auth/logout', () => {
    it('GET /auth/me returns the logged-in user, and 401 without a session', async () => {
      const app = makeApp();
      const { res: registered } = await register(app);
      const me = await request(app).get('/api/v1/auth/me').set('Cookie', cookiePair(registered));
      expect(me.status).toBe(200);
      expect(me.body).toEqual(registered.body);

      const anonymous = await request(app).get('/api/v1/auth/me');
      expect(anonymous.status).toBe(401);
      expect(apiErrorSchema.parse(anonymous.body).error.code).toBe('UNAUTHORIZED');
    });

    it('issues cookies the Socket.IO session resolver accepts', async () => {
      const { body, res } = await register(makeApp());
      const identity = await resolveSession(cookiePair(res));
      expect(identity?.username).toBe(body.username);
    });

    it('logout deletes the session, clears the cookie, and the old cookie stops working', async () => {
      const app = makeApp();
      const { res: registered } = await register(app);
      const cookie = cookiePair(registered);

      const out = await request(app).post('/api/v1/auth/logout').set('Cookie', cookie);
      expect(out.status).toBe(204);
      expect(sessionCookie(out)).toMatch(/^kc_session=;/);
      expect(sessionCookie(out)).toMatch(/Expires=Thu, 01 Jan 1970/);

      const me = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);
      expect(me.status).toBe(401);
    });

    it('logout without a session is a 204 no-op', async () => {
      const res = await request(makeApp()).post('/api/v1/auth/logout');
      expect(res.status).toBe(204);
    });

    it('an expired session is rejected', async () => {
      const app = makeApp();
      const { body, res } = await register(app);
      const token = cookiePair(res).slice(SESSION_COOKIE_NAME.length + 1);
      await prisma.session.update({
        where: { tokenHash: hashSessionToken(token) },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const me = await request(app).get('/api/v1/auth/me').set('Cookie', cookiePair(res));
      expect(me.status).toBe(401);

      // Logging in again also clears that user's expired sessions.
      await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: body.username, password: body.password });
      const rows = await prisma.session.findMany({
        where: { user: { usernameNormalized: body.username.toLowerCase() } },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('rate limits (NFR-SEC-3)', () => {
    it.each(['/api/v1/auth/register', '/api/v1/auth/login'])(
      '%s allows 10 requests per minute per IP, then 429',
      async (path) => {
        const app = makeApp();
        // Invalid bodies: the limiter counts them too, and they never touch the DB.
        for (let i = 0; i < 10; i += 1) {
          const res = await request(app).post(path).send({});
          expect(res.status).toBe(400);
        }
        const limited = await request(app).post(path).send({});
        expect(limited.status).toBe(429);
        expect(apiErrorSchema.parse(limited.body).error.code).toBe('RATE_LIMITED');
      },
    );
  });
});
