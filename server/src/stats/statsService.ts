import {
  raceHistoryPageSchema,
  type MyRacesQuery,
  type Paginated,
  type RaceHistoryItemDTO,
  type StatsDTO,
  type StatsMode,
  type StatsQuery,
} from '@keyclashr/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import {
  STATS_RECENT_RACES,
  buildStats,
  raceModeFor,
  rangeStart,
  toHistoryItem,
} from './statsAggregation.js';

export type StatsService = {
  /** `GET /me/stats` (FR-STATS-1 to FR-STATS-5). */
  getStats: (userId: string, query: StatsQuery) => Promise<StatsDTO>;
  /** `GET /me/races` (FR-STATS-6): newest first. */
  getHistory: (userId: string, query: MyRacesQuery) => Promise<Paginated<RaceHistoryItemDTO>>;
};

/** The user's saved races, optionally limited by mode and start time. */
export function participationWhere(
  userId: string,
  mode: StatsMode,
  since: Date | null,
): Prisma.RaceParticipantWhereInput {
  const raceMode = raceModeFor(mode);
  return {
    userId,
    race: {
      ...(raceMode ? { mode: raceMode } : {}),
      ...(since ? { startedAt: { gte: since } } : {}),
    },
  };
}

/** Newest race first; the participant id breaks ties so pages never overlap. */
const NEWEST_FIRST = [
  { race: { startedAt: 'desc' } },
  { id: 'desc' },
] satisfies Prisma.RaceParticipantOrderByWithRelationInput[];

export function createStatsService(
  prisma: Pick<PrismaClient, 'raceParticipant'>,
  now: () => number = Date.now,
): StatsService {
  return {
    async getStats(userId, { range, mode }) {
      const where = participationWhere(userId, mode, rangeStart(range, now()));

      const [totals, outcomes, recent] = await Promise.all([
        prisma.raceParticipant.aggregate({
          where,
          _count: { _all: true },
          _max: { wpm: true },
          _avg: { accuracy: true },
        }),
        prisma.raceParticipant.groupBy({
          by: ['result'],
          where: { ...where, result: { not: null } },
          _count: { _all: true },
        }),
        prisma.raceParticipant.findMany({
          where,
          orderBy: NEWEST_FIRST,
          take: STATS_RECENT_RACES,
          select: {
            raceId: true,
            wpm: true,
            accuracy: true,
            race: { select: { startedAt: true, mode: true } },
          },
        }),
      ]);

      return buildStats({
        range,
        mode,
        totalRaces: totals._count._all,
        bestWpm: totals._max.wpm,
        avgAccuracy: totals._avg.accuracy,
        outcomes: Object.fromEntries(
          outcomes.flatMap((group) => (group.result ? [[group.result, group._count._all]] : [])),
        ),
        recent,
      });
    },

    async getHistory(userId, { page, pageSize, mode }) {
      const where = participationWhere(userId, mode, null);

      const [totalItems, rows] = await Promise.all([
        prisma.raceParticipant.count({ where }),
        prisma.raceParticipant.findMany({
          where,
          orderBy: NEWEST_FIRST,
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: {
            id: true,
            raceId: true,
            wpm: true,
            accuracy: true,
            result: true,
            status: true,
            race: {
              select: {
                mode: true,
                startedAt: true,
                participants: { select: { id: true, displayName: true } },
              },
            },
          },
        }),
      ]);

      return raceHistoryPageSchema.parse({
        items: rows.map(toHistoryItem),
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      });
    },
  };
}
