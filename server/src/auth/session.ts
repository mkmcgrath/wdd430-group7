import { createHash } from 'node:crypto';
import { SESSION_COOKIE_NAME } from '@keyclashr/shared';
import { z } from 'zod';

const sessionTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export type SessionIdentity = { userId: string; username: string };
export type ResolveSession = (cookie: string | undefined) => Promise<SessionIdentity | null>;

/** Narrow repository interface so HTTP auth can reuse this resolver without I/O in tests. */
export type SessionStore = {
  session: {
    findUnique(args: {
      where: { tokenHash: string };
      select: { expiresAt: true; user: { select: { id: true; username: true } } };
    }): Promise<{ expiresAt: Date; user: { id: string; username: string } } | null>;
    deleteMany(args: { where: { tokenHash: string; expiresAt: { lte: Date } } }): Promise<unknown>;
  };
};

/** Raw tokens stay in the cookie; only a SHA-256 hash reaches the database. */
export function sessionTokenHash(cookie: string | undefined): string | null {
  const values = (cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  if (values.length !== 1) return null;
  const value = values[0]?.slice(SESSION_COOKIE_NAME.length + 1);
  const parsed = sessionTokenSchema.safeParse(value);
  return parsed.success ? createHash('sha256').update(parsed.data).digest('hex') : null;
}

export function createSessionResolver(prisma: SessionStore, now = Date.now): ResolveSession {
  return async (cookie) => {
    const tokenHash = sessionTokenHash(cookie);
    if (!tokenHash) return null;
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      select: { expiresAt: true, user: { select: { id: true, username: true } } },
    });
    if (!session) return null;
    if (session.expiresAt.getTime() <= now()) {
      await prisma.session.deleteMany({
        where: { tokenHash, expiresAt: { lte: new Date(now()) } },
      });
      return null;
    }
    return { userId: session.user.id, username: session.user.username };
  };
}
