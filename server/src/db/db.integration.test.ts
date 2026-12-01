import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { hashPassageText, parseSeedPassages, seedPassages } from './passages.js';
import { createPingDb, createPrisma } from './prisma.js';

// Needs a migrated Postgres (§17.2): `docker compose up -d db && npm run db:deploy`.
// Skipped when DATABASE_URL isn't set (no .env); CI always sets it.
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(databaseUrl === undefined)('database (real Postgres)', () => {
  const prisma = createPrisma(databaseUrl ?? '');
  afterAll(() => prisma.$disconnect());

  const passages = parseSeedPassages(
    JSON.parse(
      readFileSync(new URL('../../prisma/seed-data/passages.json', import.meta.url), 'utf8'),
    ),
  );

  it('answers the health ping', async () => {
    await expect(createPingDb(prisma)()).resolves.toBeUndefined();
  });

  it('seeds every passage, and seeding again changes nothing', async () => {
    await seedPassages(prisma, passages);
    const again = await seedPassages(prisma, passages);
    expect(again).toEqual({ created: 0, updated: 0, unchanged: passages.length });

    const hashes = passages.map((p) => hashPassageText(p.text));
    const rows = await prisma.passage.findMany({ where: { textHash: { in: hashes } } });
    expect(rows).toHaveLength(passages.length);
    for (const row of rows) expect(row.charCount).toBe(row.text.length);
  });
});
