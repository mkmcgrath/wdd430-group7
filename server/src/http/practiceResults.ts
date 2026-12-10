
import {
  practiceResultInputSchema,
  type PracticeResultResponse,
} from '@keyclashr/shared';
import { Router } from 'express';
import type { PracticeResultService } from '../races/practiceResultService.js';
import { AppError } from './errors.js';
import type { AuthedResponse, RequireAuth } from './middleware/requireAuth.js';
import { validate, type ValidatedLocals } from './middleware/validate.js';

export type PracticeResultsRouterDeps = {
  practiceResults: PracticeResultService;
  requireAuth: RequireAuth;
};

const schemas = { body: practiceResultInputSchema };

/** POST /practice-results (§13.2). Requires a logged-in user. */
export function createPracticeResultsRouter({
  practiceResults,
  requireAuth,
}: PracticeResultsRouterDeps): Router {
  const router = Router();

  router.post(
    '/practice-results',
    requireAuth,
    validate(schemas),
    async (
      _req,
      res: AuthedResponse<PracticeResultResponse, ValidatedLocals<typeof schemas>>,
    ) => {
      const user = res.locals.user;
      const input = res.locals.validated.body;

      const result = await practiceResults.savePracticeResult(user, input);

      if (!result.raceId) {
        throw new AppError('INTERNAL', 'Could not save practice result');
      }

      res.status(201).json(result);
    },
  );

  return router;
}
