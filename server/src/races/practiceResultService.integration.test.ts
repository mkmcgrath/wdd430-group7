import { randomUUID } from 'node:crypto';
import {
  passageDtoSchema,
  wpmSamplesSchema,
  type PassageDTO,
  type PracticeResultInput,
} from '@keyclashr/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrisma } from '../db/prisma.js';
import { createPracticeResultService } from './practiceResultService.js';

// Requires a migrated, seeded PostgreSQL database.
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(databaseUrl === undefined)('practice result service (real Postgres)', () => {
  const prisma = createPrisma(databaseUrl ?? '');
  const now = Date.UTC(2026, 11, 10, 12, 0, 0);
  const service = createPracticeResultService(prisma, () => now);
  const suffix = randomUUID().slice(0, 8);

  let passage: PassageDTO;
  let userId: string;
  const raceIds: string[] = [];

  beforeAll(async () => {
    const row = await prisma.passage.findFirst({
      select: {
        id: true,
        text: true,
        source: true,
        difficulty: true,
        charCount: true,
      },
    });

    if (!row) throw new Error('No passages: run npm run db:seed first');

    passage = passageDtoSchema.parse(row);

    const user = await prisma.user.create({
      data: {
        username: `practice${suffix}`,
        usernameNormalized: `practice${suffix}`,
        email: `practice-${suffix}@example.test`,
        passwordHash: 'not-a-real-hash',
      },
    });

    userId = user.id;
  });

  afterAll(async () => {
    await prisma.race.deleteMany({ where: { id: { in: raceIds } } });
    if (userId) {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await prisma.$disconnect();
  });

  it('saves a solo practice result and its participant in one Race', async () => {
    const input: PracticeResultInput = {
      passageId: passage.id,
      durationMs: 60_000,
      totalKeystrokes: passage.charCount + 5,
      errorKeystrokes: 5,
      wpmSamples: [
        { t: 1, wpm: 30 },
        { t: 10, wpm: 50 },
      ],
    };

    const result = await service.savePracticeResult(
      { userId, username: `practice${suffix}` },
      input,
    );

    raceIds.push(result.raceId);

    const race = await prisma.race.findUniqueOrThrow({
      where: { id: result.raceId },
      include: { participants: true },
    });

    expect(race).toMatchObject({
      mode: 'SOLO',
      passageId: passage.id,
      startedAt: new Date(now - input.durationMs),
      endedAt: new Date(now),
    });

    expect(race.participants).toHaveLength(1);

    const participant = race.participants[0];
    if (!participant) throw new Error('Expected a participant');

    expect(participant).toMatchObject({
      userId,
      displayName: `practice${suffix}`,
      isGuest: false,
      place: null,
      result: null,
      status: 'FINISHED',
      durationMs: input.durationMs,
      charsTyped: passage.charCount,
      totalKeystrokes: input.totalKeystrokes,
      errorKeystrokes: input.errorKeystrokes,
    });

    expect(participant.wpm).toBeCloseTo(passage.charCount / 5);
    expect(participant.accuracy).toBeCloseTo(
      (input.totalKeystrokes - input.errorKeystrokes) /
        input.totalKeystrokes,
    );

    expect(wpmSamplesSchema.parse(participant.wpmSamples)).toEqual(
      input.wpmSamples,
    );
  });

  it('rejects a passage that does not exist', async () => {
    await expect(
      service.savePracticeResult(
        { userId, username: `practice${suffix}` },
        {
          passageId: randomUUID(),
          durationMs: 60_000,
          totalKeystrokes: 100,
          errorKeystrokes: 0,
          wpmSamples: [],
        },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('rejects a result with too few keystrokes', async () => {
    await expect(
      service.savePracticeResult(
        { userId, username: `practice${suffix}` },
        {
          passageId: passage.id,
          durationMs: 60_000,
          totalKeystrokes: passage.charCount - 1,
          errorKeystrokes: 0,
          wpmSamples: [],
        },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('rejects an impossibly fast result', async () => {
    await expect(
      service.savePracticeResult(
        { userId, username: `practice${suffix}` },
        {
          passageId: passage.id,
          durationMs: 1,
          totalKeystrokes: passage.charCount,
          errorKeystrokes: 0,
          wpmSamples: [],
        },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});
