import { raceDetailDtoSchema, type RaceDetailDTO } from '@keyclashr/shared';
import type { PrismaClient } from '../generated/prisma/client.js';

export type RaceDetailService = {
  getRace: (id: string) => Promise<RaceDetailDTO | null>;
};

export function createRaceDetailService(prisma: Pick<PrismaClient, 'race'>): RaceDetailService {
  return {
    async getRace(id) {
      const race = await prisma.race.findUnique({
        where: { id },
        select: {
          id: true,
          mode: true,
          startedAt: true,
          endedAt: true,
          passage: {
            select: {
              id: true,
              text: true,
              source: true,
              difficulty: true,
            },
          },
          participants: {
            orderBy: { createdAt: 'asc' },
            select: {
              displayName: true,
              isGuest: true,
              place: true,
              result: true,
              status: true,
              wpm: true,
              accuracy: true,
              durationMs: true,
              wpmSamples: true,
            },
          },
        },
      });

      if (!race) return null;

      return raceDetailDtoSchema.parse({
        ...race,
        startedAt: race.startedAt.toISOString(),
        endedAt: race.endedAt.toISOString(),
      });
    },
  };
}
