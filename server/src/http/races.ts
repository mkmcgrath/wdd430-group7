import { raceIdParamsSchema, type RaceDetailDTO } from '@keyclashr/shared';
import { Router } from 'express';
import type { RaceDetailService } from '../races/raceDetailService.js';
import { AppError } from './errors.js';
import { validate, type ValidatedResponse } from './middleware/validate.js';

export type RacesRouterDeps = {
  raceDetails: RaceDetailService;
};

const schemas = { params: raceIdParamsSchema };

/** GET /races/:id (§13.2). Public saved race details. */
export function createRacesRouter({ raceDetails }: RacesRouterDeps): Router {
  const router = Router();

  router.get(
    '/races/:id',
    validate(schemas),
    async (_req, res: ValidatedResponse<typeof schemas, RaceDetailDTO>) => {
      const { id } = res.locals.validated.params;
      const race = await raceDetails.getRace(id);

      if (!race) {
        throw new AppError('NOT_FOUND', 'Race not found');
      }

      res.set('Cache-Control', 'no-store');
      res.status(200).json(race);
    },
  );

  return router;
}
