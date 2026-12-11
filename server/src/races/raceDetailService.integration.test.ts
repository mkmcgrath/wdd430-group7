import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { raceDetailDtoSchema } from '@keyclashr/shared';
import { createPrisma } from '../db/prisma.js';
import { createRaceDetailService } from './raceDetailService.js';

// Needs a migrated, seeded Postgres database.
// Skipped when DATABASE_URL isn't set; CI always sets it.
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(databaseUrl === undefined)('race detail service (real Postgres)', () => {
  const prisma = createPrisma(databaseUrl ?? '');
  const service = createRaceDetailService(prisma);
  const raceIds: string[] = [];
  let passageId: string;
  let passageText: string;

  beforeAll(async () => {
    const passage = await prisma.passage.findFirst({
      select: { id: true, text: true, charCount: true },
    });

    if (!passage) throw new Error('No passages: run `npm run db:seed` first');

    passageId = passage.id;
    passageText = passage.text;

    const race = await prisma.race.create({
      data: {
        mode: 'DUEL',
        passage: { connect: { id: passage.id } },
        startedAt: new Date('2026-12-10T18:00:00.000Z'),
        endedAt: new Date('2026-12-10T18:01:00.000Z'),
        participants: {
          create: [
            {
              displayName: 'SavedWinner',
              isGuest: true,
              place: 1,
              result: 'WIN',
              status: 'FINISHED',
              wpm: 65,
              accuracy: 0.98,
              durationMs: 30000,
              charsTyped: passage.charCount,
              totalKeystrokes: passage.charCount + 2,
              errorKeystrokes: 2,
              wpmSamples: [
                { t: 1, wpm: 45 },
                { t: 2, wpm: 65 },
              ],
            },
            {
              displayName: 'SavedLoser',
              isGuest: true,
              place: 2,
              result: 'LOSS',
              status: 'FINISHED',
              wpm: 50,
              accuracy: 0.95,
              durationMs: 60000,
              charsTyped: passage.charCount,
              totalKeystrokes: passage.charCount + 3,
              errorKeystrokes: 3,
              wpmSamples: [
                { t: 1, wpm: 40 },
                { t: 2, wpm: 50 },
              ],
            },
          ],
        },
      },
      select: { id: true },
    });

    raceIds.push(race.id);
  });

  afterAll(async () => {
    await prisma.race.deleteMany({ where: { id: { in: raceIds } } });
    await prisma.$disconnect();
  });

  it('retrieves a saved race with its passage and participants', async () => {
    const raceId = raceIds[0];
    if (!raceId) throw new Error('Race ID was not recorded');

    const race = await service.getRace(raceId);

    expect(race).not.toBeNull();
    if (!race) throw new Error('Race was not found');

    expect(raceDetailDtoSchema.parse(race)).toMatchObject({
      id: raceIds[0],
      mode: 'DUEL',
      passage: {
        id: passageId,
        text: passageText,
      },
      participants: [
        {
          displayName: 'SavedWinner',
          place: 1,
          result: 'WIN',
          wpm: 65,
          wpmSamples: [
            { t: 1, wpm: 45 },
            { t: 2, wpm: 65 },
          ],
        },
        {
          displayName: 'SavedLoser',
          place: 2,
          result: 'LOSS',
          wpm: 50,
        },
      ],
    });
  });

  it('returns null when the race does not exist', async () => {
    const race = await service.getRace(randomUUID());

    expect(race).toBeNull();
  });
});
