import { randomInt } from 'node:crypto';
import {
  passageDtoSchema,
  type Difficulty,
  type PassageDTO,
  type RandomPassageQuery,
} from '@keyclashr/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

export type PassageService = {
  /**
   * A uniformly random passage (§7.6), optionally of one difficulty, never `exclude` unless
   * it is the only match. Resolves `null` only when nothing matches the difficulty.
   */
  pickRandom(query?: RandomPassageQuery): Promise<PassageDTO | null>;
};

/** Which passages a pick may come from. */
export type PassageFilter = { difficulty?: Difficulty; notId?: string };

/** A uniformly random passage matching `filter`, or `null` if none match. */
export type PickMatching = (filter: PassageFilter) => Promise<PassageDTO | null>;

/**
 * Applies `exclude` (the previous passage, §7.6) as a preference, not a hard filter:
 * when the excluded passage is the only one of that difficulty, a repeat beats a 404.
 */
export async function pickRandomPassage(
  pickMatching: PickMatching,
  { exclude, difficulty }: RandomPassageQuery = {},
): Promise<PassageDTO | null> {
  const byDifficulty: PassageFilter = difficulty ? { difficulty } : {};
  if (exclude) {
    const other = await pickMatching({ ...byDifficulty, notId: exclude });
    if (other) return other;
  }
  return pickMatching(byDifficulty);
}

const PASSAGE_DTO_SELECT = {
  id: true,
  text: true,
  source: true,
  difficulty: true,
  charCount: true,
} satisfies Prisma.PassageSelect;

/** Counts the matching rows and reads one at a random offset, instead of loading them all. */
export function createPrismaPickMatching(prisma: Pick<PrismaClient, 'passage'>): PickMatching {
  return async ({ difficulty, notId }) => {
    const where: Prisma.PassageWhereInput = {
      ...(difficulty ? { difficulty } : {}),
      ...(notId ? { id: { not: notId } } : {}),
    };
    const count = await prisma.passage.count({ where });
    if (count === 0) return null;
    const row = await prisma.passage.findFirst({
      where,
      // A stable order, so each offset maps to exactly one row.
      orderBy: { id: 'asc' },
      skip: randomInt(count),
      select: PASSAGE_DTO_SELECT,
    });
    // `null` only if rows were deleted between the two queries; passages are seed data.
    return row ? passageDtoSchema.parse(row) : null;
  };
}

/**
 * Shared random-passage query (T-B-3), used by `GET /passages/random`. The realtime
 * server can switch its own selector (`realtime/passages.ts`) to this later.
 */
export function createPassageService(prisma: Pick<PrismaClient, 'passage'>): PassageService {
  const pickMatching = createPrismaPickMatching(prisma);
  return { pickRandom: (query) => pickRandomPassage(pickMatching, query) };
}
