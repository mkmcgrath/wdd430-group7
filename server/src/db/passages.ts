import { createHash } from 'node:crypto';
import {
  DIFFICULTIES,
  difficultySchema,
  passageTextSchema,
  PASSAGE_SOURCE_MAX_LENGTH,
  type Difficulty,
} from '@keyclashr/shared';
import { z } from 'zod';
import type { PrismaClient } from './prisma.js';

/** Minimum number of seeded passages (§7.6). */
export const MIN_SEED_PASSAGES = 60;

/** One entry in `server/prisma/seed-data/passages.json`. */
export const seedPassageSchema = z.strictObject({
  text: passageTextSchema,
  source: z.string().trim().min(1).max(PASSAGE_SOURCE_MAX_LENGTH),
  difficulty: difficultySchema,
});

export type SeedPassage = z.infer<typeof seedPassageSchema>;

/** sha256 hex of the text; the unique key for idempotent seeding (§12.2). */
export const hashPassageText = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');

export class SeedDataError extends Error {
  override readonly name = 'SeedDataError';
  constructor(readonly problems: readonly string[]) {
    super(`Invalid passage seed data:\n  - ${problems.join('\n  - ')}`);
  }
}

/**
 * Validates the whole seed file against the §7.6 content rules: every entry valid,
 * no duplicate texts, at least MIN_SEED_PASSAGES passages and every difficulty used.
 * Reports every problem at once (entries are numbered from 0, as in the JSON array).
 */
export function parseSeedPassages(data: unknown): SeedPassage[] {
  const parsed = z.array(z.unknown()).safeParse(data);
  if (!parsed.success) throw new SeedDataError(['seed file must be a JSON array']);

  const problems: string[] = [];
  const passages: SeedPassage[] = [];
  const seen = new Map<string, number>();

  parsed.data.forEach((entry, index) => {
    const result = seedPassageSchema.safeParse(entry);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path.join('.') || 'entry';
        problems.push(`[${index}] ${field}: ${issue.message}`);
      }
      return;
    }
    const firstIndex = seen.get(result.data.text);
    if (firstIndex !== undefined) {
      problems.push(`[${index}] text: duplicate of entry [${firstIndex}]`);
      return;
    }
    seen.set(result.data.text, index);
    passages.push(result.data);
  });

  if (parsed.data.length < MIN_SEED_PASSAGES) {
    problems.push(`need at least ${MIN_SEED_PASSAGES} passages, found ${parsed.data.length}`);
  }
  for (const difficulty of DIFFICULTIES) {
    if (!passages.some((p) => p.difficulty === difficulty)) {
      problems.push(`no ${difficulty} passages`);
    }
  }

  if (problems.length > 0) throw new SeedDataError(problems);
  return passages;
}

export type SeedResult = { created: number; updated: number; unchanged: number };

type PassageRow = { textHash: string; source: string; difficulty: Difficulty };

/**
 * Upserts passages by text hash (§7.6), so running the seed again is a no-op.
 * Existing rows are never deleted, because races reference them.
 */
export async function seedPassages(
  prisma: PrismaClient,
  passages: readonly SeedPassage[],
): Promise<SeedResult> {
  const rows = passages.map((p) => ({ ...p, textHash: hashPassageText(p.text) }));
  const existing: PassageRow[] = await prisma.passage.findMany({
    where: { textHash: { in: rows.map((r) => r.textHash) } },
    select: { textHash: true, source: true, difficulty: true },
  });
  const byHash = new Map(existing.map((row) => [row.textHash, row]));

  const result: SeedResult = { created: 0, updated: 0, unchanged: 0 };
  const toCreate = rows.filter((r) => !byHash.has(r.textHash));
  const toUpdate = rows.filter((r) => {
    const row = byHash.get(r.textHash);
    return row !== undefined && (row.source !== r.source || row.difficulty !== r.difficulty);
  });

  await prisma.$transaction([
    prisma.passage.createMany({
      data: toCreate.map((r) => ({
        text: r.text,
        textHash: r.textHash,
        source: r.source,
        difficulty: r.difficulty,
        charCount: r.text.length,
      })),
      skipDuplicates: true,
    }),
    ...toUpdate.map((r) =>
      prisma.passage.update({
        where: { textHash: r.textHash },
        data: { source: r.source, difficulty: r.difficulty },
      }),
    ),
  ]);

  result.created = toCreate.length;
  result.updated = toUpdate.length;
  result.unchanged = rows.length - toCreate.length - toUpdate.length;
  return result;
}
