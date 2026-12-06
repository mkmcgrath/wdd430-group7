import { createHash, randomBytes } from 'node:crypto';
import type { LoginInput, PublicUser, RegisterInput } from '@keyclashr/shared';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../http/errors.js';
import { SESSION_MAX_AGE_MS } from './cookie.js';
import { hashPassword, verifyPassword } from './password.js';
import { sessionTokenHash } from './session.js';

/** A logged-in user plus the raw session token to put in the cookie (never stored). */
export type AuthResult = { user: PublicUser; token: string };

export type AuthService = {
  register(input: RegisterInput): Promise<AuthResult>;
  login(input: LoginInput): Promise<AuthResult>;
  /** Deletes the session named by the request's cookie header, if any. Never throws for a bad cookie. */
  logout(cookieHeader: string | undefined): Promise<void>;
  getPublicUser(userId: string): Promise<PublicUser | null>;
};

export type AuthServiceOptions = { bcryptCost?: number; now?: () => number };

/** Generic on purpose: never say which of identifier or password was wrong (NFR-SEC-1). */
const LOGIN_FAILED = 'Invalid username/email or password';

/**
 * 32 random bytes, base64url: 43 characters, the format `createSessionResolver` accepts.
 * Only the SHA-256 hash is stored (NFR-SEC-2).
 */
const newSessionToken = (): string => randomBytes(32).toString('base64url');
export const hashSessionToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

const toPublicUser = (user: { id: string; username: string; createdAt: Date }): PublicUser => ({
  id: user.id,
  username: user.username,
  createdAt: user.createdAt.toISOString(),
});

const publicUserSelect = { id: true, username: true, createdAt: true } as const;

/** Usernames are unique case-insensitively (§5.1); `@` can't appear in one, so it marks an email. */
const normalizeUsername = (username: string): string => username.toLowerCase();
const isEmail = (identifier: string): boolean => identifier.includes('@');

export function createAuthService(
  prisma: PrismaClient,
  { bcryptCost, now = Date.now }: AuthServiceOptions = {},
): AuthService {
  async function startSession(userId: string): Promise<string> {
    const token = newSessionToken();
    await prisma.session.create({
      data: {
        tokenHash: hashSessionToken(token),
        userId,
        expiresAt: new Date(now() + SESSION_MAX_AGE_MS),
      },
    });
    return token;
  }

  /** 409 with `details.field` naming the taken field, or null if neither is taken. */
  async function findConflict(usernameNormalized: string, email: string): Promise<AppError | null> {
    const taken = await prisma.user.findFirst({
      where: { OR: [{ usernameNormalized }, { email }] },
      select: { usernameNormalized: true },
    });
    if (!taken) return null;
    return taken.usernameNormalized === usernameNormalized
      ? new AppError('CONFLICT', 'That username is taken', { field: 'username' })
      : new AppError('CONFLICT', 'An account with that email already exists', { field: 'email' });
  }

  return {
    async register({ username, email, password }) {
      const usernameNormalized = normalizeUsername(username);
      const conflict = await findConflict(usernameNormalized, email);
      if (conflict) throw conflict;

      const passwordHash = await hashPassword(password, bcryptCost);
      let user: { id: string; username: string; createdAt: Date };
      try {
        user = await prisma.user.create({
          data: { username, usernameNormalized, email, passwordHash },
          select: publicUserSelect,
        });
      } catch (err: unknown) {
        // Lost a race with a concurrent register for the same username or email.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw (
            (await findConflict(usernameNormalized, email)) ??
            new AppError('CONFLICT', 'That username or email is taken')
          );
        }
        throw err;
      }
      return { user: toPublicUser(user), token: await startSession(user.id) };
    },

    async login({ identifier, password }) {
      const where = isEmail(identifier)
        ? { email: identifier.toLowerCase() }
        : { usernameNormalized: normalizeUsername(identifier) };
      const user = await prisma.user.findUnique({
        where,
        select: { ...publicUserSelect, passwordHash: true },
      });
      // Always one bcrypt comparison, whether or not the user exists.
      const ok = await verifyPassword(password, user?.passwordHash ?? null);
      if (!user || !ok) throw new AppError('UNAUTHORIZED', LOGIN_FAILED);

      // Housekeeping: this user's expired sessions are dead weight.
      await prisma.session.deleteMany({
        where: { userId: user.id, expiresAt: { lte: new Date(now()) } },
      });
      return { user: toPublicUser(user), token: await startSession(user.id) };
    },

    async logout(cookieHeader) {
      const tokenHash = sessionTokenHash(cookieHeader);
      if (tokenHash) await prisma.session.deleteMany({ where: { tokenHash } });
    },

    async getPublicUser(userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: publicUserSelect,
      });
      return user ? toPublicUser(user) : null;
    },
  };
}
