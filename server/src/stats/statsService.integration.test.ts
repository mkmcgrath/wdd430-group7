import { randomUUID } from 'node:crypto';
import {
  raceHistoryPageSchema,
  statsDtoSchema,
  type ParticipantStatus,
  type RaceMode,
  type RaceResult,
} from '@keyclashr/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrisma } from '../db/prisma.js';
import { createStatsService } from './statsService.js';

// Needs a migrated, seeded Postgres database.
// Skipped when DATABASE_URL isn't set; CI always sets it.
const databaseUrl = process.env.DATABASE_URL;

const DAY = 24 * 60 * 60 * 1000;

type Seat = {
  userId: string | null;
  displayName: string;
  wpm: number;
  accuracy: number;
  result: RaceResult | null;
  status?: ParticipantStatus;
};

describe.skipIf(databaseUrl === undefined)('stats service (real Postgres)', () => {
  const prisma = createPrisma(databaseUrl ?? '');
  const now = Date.UTC(2026, 11, 12, 12, 0, 0);
  const service = createStatsService(prisma, () => now);
  const suffix = randomUUID().slice(0, 8);
  const me = `Me${suffix}`;
  const rival = `Rival${suffix}`;
  const userIds: string[] = [];
  const raceIds: string[] = [];
  let meId = '';
  let rivalId = '';

  async function createUser(name: string): Promise<string> {
    const user = await prisma.user.create({
      data: {
        username: name,
        usernameNormalized: name.toLowerCase(),
        email: `${name.toLowerCase()}@example.test`,
        passwordHash: 'not-a-real-hash',
      },
      select: { id: true },
    });
    userIds.push(user.id);
    return user.id;
  }

  async function createRace(mode: RaceMode, daysAgo: number, seats: Seat[]): Promise<string> {
    const passage = await prisma.passage.findFirst({ select: { id: true, charCount: true } });
    if (!passage) throw new Error('No passages: run `npm run db:seed` first');

    const startedAt = new Date(now - daysAgo * DAY);
    const race = await prisma.race.create({
      data: {
        mode,
        passage: { connect: { id: passage.id } },
        startedAt,
        endedAt: new Date(startedAt.getTime() + 60_000),
        participants: {
          create: seats.map((seat, index) => ({
            userId: seat.userId,
            displayName: seat.displayName,
            isGuest: seat.userId === null,
            place: mode === 'DUEL' ? index + 1 : null,
            result: seat.result,
            status: seat.status ?? 'FINISHED',
            wpm: seat.wpm,
            accuracy: seat.accuracy,
            durationMs: 60_000,
            charsTyped: passage.charCount,
            totalKeystrokes: passage.charCount,
            errorKeystrokes: 0,
            wpmSamples: [{ t: 1, wpm: seat.wpm }],
          })),
        },
      },
      select: { id: true },
    });
    raceIds.push(race.id);
    return race.id;
  }

  const ids: Record<string, string> = {};

  beforeAll(async () => {
    meId = await createUser(me);
    rivalId = await createUser(rival);
    const mine = (
      wpm: number,
      accuracy: number,
      result: RaceResult | null,
      status?: ParticipantStatus,
    ): Seat => ({
      userId: meId,
      displayName: me,
      wpm,
      accuracy,
      result,
      status,
    });
    const theirs = (result: RaceResult): Seat => ({
      userId: rivalId,
      displayName: rival,
      wpm: 55,
      accuracy: 0.9,
      result,
    });

    ids.duelWin = await createRace('DUEL', 1, [mine(80, 0.98, 'WIN'), theirs('LOSS')]);
    ids.solo2d = await createRace('SOLO', 2, [mine(60, 0.9, null)]);
    ids.duelLoss = await createRace('DUEL', 3, [theirs('WIN'), mine(50, 0.92, 'LOSS', 'FORFEIT')]);
    ids.duelDraw = await createRace('DUEL', 10, [
      mine(70, 0.96, 'DRAW'),
      { userId: null, displayName: 'GuestRival', wpm: 70, accuracy: 0.9, result: 'DRAW' },
    ]);
    ids.solo40d = await createRace('SOLO', 40, [mine(100, 1, null)]);
    // Someone else's race in range: never counted for me.
    ids.rivalSolo = await createRace('SOLO', 1, [
      { userId: rivalId, displayName: rival, wpm: 120, accuracy: 1, result: null },
    ]);
  });

  afterAll(async () => {
    await prisma.race.deleteMany({ where: { id: { in: raceIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('summarises the last 7 days of all my races, oldest to newest in the trend', async () => {
    const stats = statsDtoSchema.parse(await service.getStats(meId, { range: '7d', mode: 'all' }));

    const { avgWpmLast10, avgAccuracy, ...counts } = stats.summary;
    expect(counts).toEqual({ totalRaces: 3, wins: 1, losses: 1, draws: 0, bestWpm: 80 });
    expect(avgWpmLast10).toBeCloseTo((80 + 60 + 50) / 3, 6);
    expect(avgAccuracy).toBeCloseTo((0.98 + 0.9 + 0.92) / 3, 6);
    expect(stats.trend.map((p) => [p.raceId, p.mode, p.wpm])).toEqual([
      [ids.duelLoss, 'DUEL', 50],
      [ids.solo2d, 'SOLO', 60],
      [ids.duelWin, 'DUEL', 80],
    ]);
    const [first, second, third] = stats.trend.map((p) => p.rollingAvgWpm);
    expect([first, second]).toEqual([50, 55]);
    expect(third).toBeCloseTo(190 / 3, 6);
    expect(stats.trend[0]?.startedAt).toBe(new Date(now - 3 * DAY).toISOString());
  });

  it('filters by mode and range (FR-STATS-5)', async () => {
    const duels = await service.getStats(meId, { range: '30d', mode: 'duel' });
    expect(duels.summary).toMatchObject({
      totalRaces: 3,
      wins: 1,
      losses: 1,
      draws: 1,
      bestWpm: 80,
    });

    const solos = await service.getStats(meId, { range: 'all', mode: 'solo' });
    expect(solos.summary).toMatchObject({
      totalRaces: 2,
      wins: 0,
      losses: 0,
      draws: 0,
      bestWpm: 100,
    });
    expect(solos.trend.map((p) => p.raceId)).toEqual([ids.solo40d, ids.solo2d]);
  });

  it("counts each user's own races only", async () => {
    // The rival's two duels with me, not my solo races or the guest's draw.
    const stats = await service.getStats(rivalId, { range: '7d', mode: 'all' });
    expect(stats.summary).toMatchObject({ totalRaces: 3, wins: 1, losses: 1, bestWpm: 120 });

    const history = await service.getHistory(rivalId, { page: 1, pageSize: 20, mode: 'duel' });
    expect(history.items.map((item) => [item.raceId, item.opponentName])).toEqual([
      [ids.duelWin, me],
      [ids.duelLoss, me],
    ]);
  });

  it('returns empty stats for a user with no races (FR-STATS-8)', async () => {
    const none = await service.getStats(randomUUID(), { range: 'all', mode: 'all' });
    expect(none.summary).toEqual({
      totalRaces: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      bestWpm: null,
      avgWpmLast10: null,
      avgAccuracy: null,
    });
    expect(none.trend).toEqual([]);
  });

  it('pages my history newest first, naming the opponent in duels (FR-STATS-6)', async () => {
    const page = raceHistoryPageSchema.parse(
      await service.getHistory(meId, { page: 1, pageSize: 20, mode: 'all' }),
    );

    expect(page).toMatchObject({ page: 1, pageSize: 20, totalItems: 5, totalPages: 1 });
    expect(
      page.items.map((item) => [item.raceId, item.opponentName, item.result, item.status]),
    ).toEqual([
      [ids.duelWin, rival, 'WIN', 'FINISHED'],
      [ids.solo2d, null, null, 'FINISHED'],
      [ids.duelLoss, rival, 'LOSS', 'FORFEIT'],
      [ids.duelDraw, 'GuestRival', 'DRAW', 'FINISHED'],
      [ids.solo40d, null, null, 'FINISHED'],
    ]);
  });

  it('paginates and filters history by mode', async () => {
    const last = await service.getHistory(meId, { page: 3, pageSize: 2, mode: 'all' });
    expect(last).toMatchObject({ page: 3, pageSize: 2, totalItems: 5, totalPages: 3 });
    expect(last.items.map((item) => item.raceId)).toEqual([ids.solo40d]);

    const beyond = await service.getHistory(meId, { page: 4, pageSize: 2, mode: 'all' });
    expect(beyond.items).toEqual([]);

    const solos = await service.getHistory(meId, { page: 1, pageSize: 20, mode: 'solo' });
    expect(solos.items.map((item) => item.raceId)).toEqual([ids.solo2d, ids.solo40d]);
  });
});
