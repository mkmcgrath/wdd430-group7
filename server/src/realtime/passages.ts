import { randomInt } from 'node:crypto';
import { passageDtoSchema, type PassageDTO } from '@keyclashr/shared';
import type { PrismaClient } from '../db/prisma.js';

export type SelectPassage = (excludeId?: string) => Promise<PassageDTO>;

export function createPassageSelector(prisma: Pick<PrismaClient, 'passage'>): SelectPassage {
  return async (excludeId) => {
    const passages = await prisma.passage.findMany({
      ...(excludeId && { where: { id: { not: excludeId } } }),
      select: { id: true, text: true, source: true, difficulty: true, charCount: true },
    });
    if (passages.length === 0) throw new Error('No passages available');
    return passageDtoSchema.parse(passages[randomInt(passages.length)]);
  };
}
