
import {
  MAX_PLAUSIBLE_WPM,
  accuracy,
  wpm,
  type PracticeResultInput,
} from '@keyclashr/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../http/errors.js';

export type PracticeResultService = {
  savePracticeResult: (
    user: { userId: string; username: string },
    input: PracticeResultInput,
  ) => Promise<{ raceId: string }>;
};

export function createPracticeResultService(
  prisma: Pick<PrismaClient, 'passage' | 'race'>,
  now: () => number = Date.now,
): PracticeResultService {
  return {
    async savePracticeResult(user, input) {
      // 1. Find the passage that the user completed.
      const passage = await prisma.passage.findUnique({
        where: { id: input.passageId },
        select: { id: true, charCount: true },
      });

      if (!passage) {
        throw new AppError('NOT_FOUND', 'Passage not found');
      }

      // 2. Verify that the user typed the entire passage.
      if (input.totalKeystrokes < passage.charCount) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Not enough keystrokes to complete the passage',
          { field: 'totalKeystrokes' },
        );
      }

      // 3. Calculate scores on the server.
      // Never trust WPM or accuracy calculated by the browser.
      const calculatedWpm = wpm(passage.charCount, input.durationMs);
      const calculatedAccuracy = accuracy(
        input.totalKeystrokes,
        input.errorKeystrokes,
      );

      // 4. Reject impossibly fast results.
      if (calculatedWpm > MAX_PLAUSIBLE_WPM) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Practice result exceeds the maximum plausible WPM',
          { field: 'durationMs' },
        );
      }

      // 5. Estimate start and end using the server clock.
      const endedAt = new Date(now());
      const startedAt = new Date(endedAt.getTime() - input.durationMs);

      // 6. Save the race and participant together.
      const race = await prisma.race.create({
        data: {
          mode: 'SOLO',
          passage: { connect: { id: passage.id } },
          startedAt,
          endedAt,
          participants: {
            create: {
              user: { connect: { id: user.userId } },
              displayName: user.username,
              isGuest: false,
              place: null,
              result: null,
              status: 'FINISHED',
              wpm: calculatedWpm,
              accuracy: calculatedAccuracy,
              durationMs: input.durationMs,
              charsTyped: passage.charCount,
              totalKeystrokes: input.totalKeystrokes,
              errorKeystrokes: input.errorKeystrokes,
              wpmSamples: input.wpmSamples,
            },
          },
        },
        select: { id: true },
      });

      // 7. Return the saved race ID.
      return { raceId: race.id };
    },
  };
}
