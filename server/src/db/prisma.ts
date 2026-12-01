import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { PingDb } from '../http/health.js';

export type { PrismaClient };

/**
 * Creates the app's Prisma client. Prisma 7 talks to Postgres through a driver adapter;
 * pass the pooled `DATABASE_URL` (§18.2). One client per process; close it on shutdown.
 */
export const createPrisma = (databaseUrl: string): PrismaClient =>
  new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });

/** `SELECT 1` for `/api/v1/health`. Rejects if the database is unreachable. */
export const createPingDb =
  (prisma: PrismaClient): PingDb =>
  async () => {
    await prisma.$queryRaw`SELECT 1`;
  };
