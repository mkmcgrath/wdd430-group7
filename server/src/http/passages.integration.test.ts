import { DIFFICULTIES, passageDtoSchema, type PassageDTO } from '@keyclashr/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrisma } from '../db/prisma.js';
import { createPassageService, createPrismaPickMatching } from '../passages/passageService.js';
import { createTestApp } from '../test/helpers.js';

// Needs a migrated and seeded Postgres (§17.2):
// `docker compose up -d db && npm run db:deploy && npm run db:seed`.
// Skipped when DATABASE_URL isn't set (no .env); CI always sets it and seeds.
const databaseUrl = process.env.DATABASE_URL;

/** Enough draws that a filter bug would almost surely show up, without slowing CI. */
const DRAWS = 25;

describe.skipIf(databaseUrl === undefined)('GET /passages/random (real Postgres)', () => {
  const prisma = createPrisma(databaseUrl ?? '');
  const app: Express = createTestApp({ passageService: createPassageService(prisma) });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function draw(query: Record<string, string> = {}): Promise<PassageDTO> {
    const res = await request(app).get('/api/v1/passages/random').query(query);
    expect(res.status).toBe(200);
    return passageDtoSchema.parse(res.body);
  }

  async function drawMany(query: Record<string, string> = {}): Promise<PassageDTO[]> {
    return Promise.all(Array.from({ length: DRAWS }, () => draw(query)));
  }

  it('returns a seeded passage exactly as stored', async () => {
    const passage = await draw();
    const row = await prisma.passage.findUnique({ where: { id: passage.id } });
    expect(row).not.toBeNull();
    expect(passage).toEqual({
      id: row?.id,
      text: row?.text,
      source: row?.source,
      difficulty: row?.difficulty,
      charCount: row?.charCount,
    });
    expect(passage.charCount).toBe(passage.text.length);
  });

  it('is random: repeated calls return more than one passage', async () => {
    const ids = new Set((await drawMany()).map((p) => p.id));
    expect(ids.size).toBeGreaterThan(1);
  });

  it.each(DIFFICULTIES)('only returns %s passages when asked', async (difficulty) => {
    const passages = await drawMany({ difficulty });
    expect(passages.every((p) => p.difficulty === difficulty)).toBe(true);
  });

  it('never returns the excluded passage when others match', async () => {
    const first = await draw({ difficulty: 'EASY' });
    const next = await drawMany({ difficulty: 'EASY', exclude: first.id });
    expect(next.every((p) => p.id !== first.id && p.difficulty === 'EASY')).toBe(true);
  });

  it('ignores an exclude id that matches no passage', async () => {
    await draw({ exclude: '00000000-0000-4000-8000-000000000000' });
  });

  describe('createPrismaPickMatching', () => {
    const pickMatching = createPrismaPickMatching(prisma);

    it('skips notId for every HARD passage (checked id by id, not by chance)', async () => {
      const hard = await prisma.passage.findMany({
        where: { difficulty: 'HARD' },
        select: { id: true },
      });
      expect(hard.length).toBeGreaterThan(1); // §7.6: seed spreads passages across difficulties
      for (const { id } of hard) {
        const other = await pickMatching({ difficulty: 'HARD', notId: id });
        expect(other?.difficulty).toBe('HARD');
        expect(other?.id).not.toBe(id);
      }
    });
  });
});
