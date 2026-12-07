import { randomPassageQuerySchema, type PassageDTO } from '@keyclashr/shared';
import { Router } from 'express';
import type { PassageService } from '../passages/passageService.js';
import { AppError } from './errors.js';
import { validate, type ValidatedResponse } from './middleware/validate.js';

export type PassagesRouterDeps = {
  passages: PassageService;
};

const randomSchemas = { query: randomPassageQuerySchema };

/** `/passages/*` routes (§13.2). Mounted under `/api/v1`. Public. */
export function createPassagesRouter({ passages }: PassagesRouterDeps): Router {
  const router = Router();

  router.get(
    '/passages/random',
    validate(randomSchemas),
    async (_req, res: ValidatedResponse<typeof randomSchemas, PassageDTO>) => {
      const passage = await passages.pickRandom(res.locals.validated.query);
      if (!passage) throw new AppError('NOT_FOUND', 'No passages available');
      // Each call should be a fresh pick; never let a browser or proxy replay one.
      res.set('Cache-Control', 'no-store');
      res.status(200).json(passage);
    },
  );

  return router;
}
