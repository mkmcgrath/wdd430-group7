import {
  myRacesQuerySchema,
  statsQuerySchema,
  type Paginated,
  type RaceHistoryItemDTO,
  type StatsDTO,
} from '@keyclashr/shared';
import { Router } from 'express';
import type { StatsService } from '../stats/statsService.js';
import type { AuthedResponse, RequireAuth } from './middleware/requireAuth.js';
import { validate, type ValidatedLocals } from './middleware/validate.js';

export type MeRouterDeps = {
  stats: StatsService;
  requireAuth: RequireAuth;
};

const historySchemas = { query: myRacesQuerySchema };
const statsSchemas = { query: statsQuerySchema };

/** `GET /me/races` and `GET /me/stats` (§13.2). Both need a logged-in user. */
export function createMeRouter({ stats, requireAuth }: MeRouterDeps): Router {
  const router = Router();

  router.get(
    '/me/races',
    requireAuth,
    validate(historySchemas),
    async (
      _req,
      res: AuthedResponse<Paginated<RaceHistoryItemDTO>, ValidatedLocals<typeof historySchemas>>,
    ) => {
      const page = await stats.getHistory(res.locals.user.userId, res.locals.validated.query);
      res.set('Cache-Control', 'no-store');
      res.status(200).json(page);
    },
  );

  router.get(
    '/me/stats',
    requireAuth,
    validate(statsSchemas),
    async (_req, res: AuthedResponse<StatsDTO, ValidatedLocals<typeof statsSchemas>>) => {
      const body = await stats.getStats(res.locals.user.userId, res.locals.validated.query);
      res.set('Cache-Control', 'no-store');
      res.status(200).json(body);
    },
  );

  return router;
}
