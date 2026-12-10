import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { passageDtoSchema, wpmSamplesSchema, type PassageDTO } from '@keyclashr/shared';
import { createPrisma } from '../db/prisma.js';
import { playDuel } from '../test/duel.js';
import { createRaceService } from './raceService.js';

// Needs a migrated, seeded Postgres (§17.2): `docker compose up -d db && npm run db:deploy`.
// Skipped when DATABASE_URL isn't set (no .env); CI always sets it.
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(databaseUrl === undefined)('race service (real Postgres)', () => {
  const prisma = createPrisma(databaseUrl ?? '');
  const service = createRaceService(prisma);
  const suffix = randomUUID().slice(0, 8);
  let passage: PassageDTO;
  let userId: string;
  const raceIds: string[] = [];

  beforeAll(async () => {
    const row = await prisma.passage.findFirst({
      select: { id: true, text: true, source: true, difficulty: true, charCount: true },
    });
    if (!row) throw new Error('No passages: run `npm run db:seed` first');
    passage = passageDtoSchema.parse(row);
    const user = await prisma.user.create({
      data: {
        username: `duel${suffix}`,
        usernameNormalized: `duel${suffix}`,
        email: `duel-${suffix}@example.test`,
        passwordHash: 'not-a-real-hash',
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    await prisma.race.deleteMany({ where: { id: { in: raceIds } } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it('saves a registered-vs-guest duel as one Race with two participants', async () => {
    const { room } = playDuel(
      passage,
      { displayName: `duel${suffix}`, userId },
      { displayName: 'Guesty', userId: null },
      { aMs: 30_000, bMs: 20_000 },
    );

    const raceId = await service.saveDuel(room);
    raceIds.push(raceId);

    const race = await prisma.race.findUniqueOrThrow({
      where: { id: raceId },
      include: { participants: { orderBy: { place: 'asc' } } },
    });
    expect(race).toMatchObject({
      mode: 'DUEL',
      passageId: passage.id,
      startedAt: new Date(room.startedAt),
      endedAt: new Date(room.startedAt + 30_000),
    });
    expect(race.participants).toHaveLength(2);
    const [winner, loser] = race.participants;
    expect(winner).toMatchObject({
      userId: null,
      displayName: 'Guesty',
      isGuest: true,
      place: 1,
      result: 'WIN',
      status: 'FINISHED',
      durationMs: 20_000,
      charsTyped: passage.charCount,
    });
    expect(loser).toMatchObject({
      userId,
      isGuest: false,
      place: 2,
      result: 'LOSS',
      durationMs: 30_000,
      totalKeystrokes: passage.charCount + 3,
      errorKeystrokes: 3,
    });
    // jsonb round-trips the samples the players saw.
    expect(wpmSamplesSchema.parse(loser?.wpmSamples)).toEqual(
      room.results.participants.find((p) => p.seatId === 'A')?.wpmSamples,
    );
  });

  it('writes nothing if one participant row fails (one transaction, §12.3)', async () => {
    const missingUser = randomUUID(); // valid uuid, but no such user: the nested write fails
    const { room } = playDuel(
      passage,
      { displayName: `duel${suffix}`, userId },
      { displayName: 'Ghost', userId: missingUser },
      { startAt: Date.now() },
    );

    await expect(service.saveDuel(room)).rejects.toThrow();
    // No orphan Race row: the Race insert rolled back with the failed participant.
    const orphans = await prisma.race.count({ where: { startedAt: new Date(room.startedAt) } });
    expect(orphans).toBe(0);
  });
});
