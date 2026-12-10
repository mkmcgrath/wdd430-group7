import { z } from 'zod';
import { participantDtoSchema, uuidSchema } from '@keyclashr/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { Room } from '../realtime/roomMachine.js';

/** A duel that just reached `results` (the payload of the machine's `persist` effect). */
export type CompletedDuel = Extract<Room, { phase: 'results' }>;

export type RaceService = {
  /**
   * Saves a finished duel (Race + both RaceParticipants) in one transaction (§12.3) and
   * resolves its `raceId`. Rejects if the duel breaks a §12.3 constraint or the write fails;
   * nothing is saved then. Whether a duel should be saved at all (at least one registered
   * player, not abandoned) is decided by the room machine before it emits `persist`.
   */
  saveDuel: (duel: CompletedDuel) => Promise<string>;
};

/** §12.3 write constraints, checked with Zod before anything reaches the database. */
const duelParticipantRecordSchema = participantDtoSchema
  .extend({
    userId: uuidSchema.nullable(),
    charsTyped: z.int().min(0),
    totalKeystrokes: z.int().min(0),
    errorKeystrokes: z.int().min(0),
  })
  .refine((p) => p.errorKeystrokes <= p.totalKeystrokes, {
    error: 'errorKeystrokes must not exceed totalKeystrokes',
    path: ['errorKeystrokes'],
  })
  .refine((p) => p.isGuest === (p.userId === null), {
    error: 'a guest has no userId and a registered player has one',
    path: ['userId'],
  });

const duelRecordSchema = z
  .object({
    passageId: uuidSchema,
    startedAt: z.date(),
    endedAt: z.date(),
    participants: z.array(duelParticipantRecordSchema).length(2),
  })
  .refine((r) => r.endedAt >= r.startedAt, {
    error: 'endedAt must not be before startedAt',
    path: ['endedAt'],
  });

export type DuelRecord = z.infer<typeof duelRecordSchema>;

/**
 * Pure: maps the in-memory results room to the rows §12.2 stores, and validates them.
 * Scores come from `results` (what the players saw); raw counts come from the room.
 * Throws a ZodError if a value is out of range.
 */
export function toDuelRecord(duel: CompletedDuel): DuelRecord {
  const participants = duel.results.participants.map((result) => {
    const live = duel.participants.find((p) => p.seat.seatId === result.seatId);
    if (!live) throw new Error(`No participant for seat ${result.seatId}`);
    return {
      userId: live.seat.userId,
      displayName: result.displayName,
      isGuest: result.isGuest,
      place: result.place,
      result: result.result,
      status: result.status,
      wpm: result.wpm,
      accuracy: result.accuracy,
      durationMs: result.durationMs,
      charsTyped: live.progress.position,
      totalKeystrokes: live.progress.totalKeystrokes,
      errorKeystrokes: live.progress.errorKeystrokes,
      wpmSamples: result.wpmSamples,
    };
  });
  // The duel ends when its last participant does (finish, forfeit or the time cap).
  const endedAt = Math.max(...duel.participants.map((p) => p.endedAt ?? duel.startedAt));
  return duelRecordSchema.parse({
    passageId: duel.passage.id,
    startedAt: new Date(duel.startedAt),
    endedAt: new Date(endedAt),
    participants,
  });
}

/**
 * Pure: the Prisma input for a duel. One nested create is a single statement batch that
 * Prisma runs in one transaction: the Race and both participants are written, or nothing.
 */
export function toRaceCreateInput(record: DuelRecord): Prisma.RaceCreateInput {
  return {
    mode: 'DUEL',
    passage: { connect: { id: record.passageId } },
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    participants: {
      create: record.participants.map((p): Prisma.RaceParticipantCreateWithoutRaceInput => ({
        ...(p.userId === null ? {} : { user: { connect: { id: p.userId } } }),
        displayName: p.displayName,
        isGuest: p.isGuest,
        place: p.place,
        result: p.result,
        status: p.status,
        wpm: p.wpm,
        accuracy: p.accuracy,
        durationMs: p.durationMs,
        charsTyped: p.charsTyped,
        totalKeystrokes: p.totalKeystrokes,
        errorKeystrokes: p.errorKeystrokes,
        wpmSamples: p.wpmSamples,
      })),
    },
  };
}

export function createRaceService(prisma: Pick<PrismaClient, 'race'>): RaceService {
  return {
    saveDuel: async (duel) => {
      const race = await prisma.race.create({
        data: toRaceCreateInput(toDuelRecord(duel)),
        select: { id: true },
      });
      return race.id;
    },
  };
}
