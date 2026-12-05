import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createSessionResolver, sessionTokenHash, type SessionStore } from './session.js';

const token = 'a'.repeat(43);
const tokenHash = createHash('sha256').update(token).digest('hex');
function store() {
  return {
    session: {
      findUnique: vi.fn<SessionStore['session']['findUnique']>(),
      deleteMany: vi.fn<SessionStore['session']['deleteMany']>().mockResolvedValue({ count: 1 }),
    },
  };
}
const row = {
  id: 'session',
  tokenHash,
  userId: 'user',
  createdAt: new Date(0),
  expiresAt: new Date(2000),
  user: { id: 'user', username: 'Alice' },
};
describe('session resolution', () => {
  it.each([
    undefined,
    '',
    'other=value',
    'kc_session=',
    'kc_session=bad',
    `kc_session=${'!'.repeat(43)}`,
    `kc_session=${token}; kc_session=${token}`,
  ])('treats absent or malformed cookies as guests: %s', async (cookie) => {
    const prisma = store();
    expect(sessionTokenHash(cookie)).toBeNull();
    await expect(createSessionResolver(prisma)(cookie)).resolves.toBeNull();
    expect(prisma.session.findUnique).not.toHaveBeenCalled();
  });
  it('hashes the session token and resolves only identity fields', async () => {
    const prisma = store();
    prisma.session.findUnique.mockResolvedValue(row);
    await expect(
      createSessionResolver(prisma, () => 1000)(`other=x; kc_session=${token}; next=y`),
    ).resolves.toEqual({ userId: 'user', username: 'Alice' });
    expect(prisma.session.findUnique).toHaveBeenCalledWith({
      where: { tokenHash },
      select: { expiresAt: true, user: { select: { id: true, username: true } } },
    });
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
  });
  it('treats unknown tokens as guests', async () => {
    const prisma = store();
    prisma.session.findUnique.mockResolvedValue(null);
    await expect(createSessionResolver(prisma)(`kc_session=${token}`)).resolves.toBeNull();
  });
  it.each([2000, 2001])('rejects and lazily deletes expired sessions at %i', async (now) => {
    const prisma = store();
    prisma.session.findUnique.mockResolvedValue(row);
    await expect(
      createSessionResolver(prisma, () => now)(`kc_session=${token}`),
    ).resolves.toBeNull();
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { tokenHash, expiresAt: { lte: new Date(now) } },
    });
  });
  it('propagates DB failures instead of downgrading authenticated connections to guests', async () => {
    const prisma = store();
    prisma.session.findUnique.mockRejectedValue(new Error('database down'));
    await expect(createSessionResolver(prisma)(`kc_session=${token}`)).rejects.toThrow(
      'database down',
    );
  });
});
