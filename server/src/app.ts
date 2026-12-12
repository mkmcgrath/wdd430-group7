import type { PracticeResultService } from './races/practiceResultService.js';
import { createPracticeResultsRouter } from './http/practiceResults.js';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { AuthService } from './auth/authService.js';
import type { ResolveSession } from './auth/session.js';
import type { PassageService } from './passages/passageService.js';
import type { Logger } from './logger.js';
import { createAuthRouter } from './http/auth.js';
import { createHealthRouter, type PingDb } from './http/health.js';
import { createPassagesRouter } from './http/passages.js';
import { apiNotFound, createErrorHandler } from './http/middleware/errorHandler.js';
import { createApiRateLimiter } from './http/middleware/rateLimit.js';
import { createRequireAuth } from './http/middleware/requireAuth.js';
import { requireJsonBody } from './http/middleware/requireJson.js';
import { createClientRouter } from './http/static.js';
import type { RaceDetailService } from './races/raceDetailService.js';
import { createRacesRouter } from './http/races.js';
import { createMeRouter } from './http/me.js';
import type { StatsService } from './stats/statsService.js';

export type AppOptions = {
  logger: Logger;
  pingDb: PingDb;
  /** Trust Render's proxy (NFR-SEC-7). True in production. */
  trustProxy: boolean;
  /** Register/login/logout and user lookups (T-B-1). */
  authService: AuthService;
  /** Random passage selection for `GET /passages/random` (T-B-3). */
  passageService: PassageService;
  /** Cookie header → logged-in user. The same resolver the Socket.IO server uses. */
  resolveSession: ResolveSession;
  /** `Secure` on the session cookie (§13.1). True in production. */
  secureCookies: boolean;
  /** Absolute path to `client/dist`. Omit when the client is served by Vite (dev) or in API tests. */
  clientDistDir?: string;
  /** Saves completed solo practice results (T-B-5). */
  practiceResults: PracticeResultService;
  raceDetails: RaceDetailService;
  /** History and stats for the logged-in user (T-C-2). */
  stats: StatsService;
};

/** Express app factory (§10). No `listen()` here, so tests can use supertest. */
export function createApp({
  logger,
  pingDb,
  trustProxy,
  authService,
  passageService,
  practiceResults,
  raceDetails,
  stats,
  resolveSession,
  secureCookies,
  clientDistDir,
}: AppOptions): Express {
  const app = express();

  if (trustProxy) app.set('trust proxy', 1);

  app.use(
    helmet({
      // NFR-SEC-4, on top of helmet's safe defaults (object-src 'none', frame-ancestors 'self', …).
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          imgSrc: ["'self'", 'data:'],
          styleSrc: ["'self'"],
          // Render terminates TLS already; upgrading would break plain-http local/E2E runs.
          upgradeInsecureRequests: null,
        },
      },
    }),
  );
  app.use(pinoHttp({ logger }));

  const api = express.Router();
  api.use(createApiRateLimiter());
  api.use(requireJsonBody);
  api.use(express.json({ limit: '100kb' }));
  api.use(createHealthRouter(pingDb, logger));
  // Pass `requireAuth` to any router with a **Required** route in §13.2.
  const requireAuth = createRequireAuth(resolveSession);
  api.use(createAuthRouter({ auth: authService, requireAuth, secureCookies }));
  api.use(createPassagesRouter({ passages: passageService }));
  api.use(createPracticeResultsRouter({ practiceResults, requireAuth }));
  api.use(createRacesRouter({ raceDetails }));
  api.use(createMeRouter({ stats, requireAuth }));
  api.use(apiNotFound);
  app.use('/api/v1', api);
  app.use('/api', apiNotFound);

  if (clientDistDir) app.use(createClientRouter(clientDistDir));

  app.use(createErrorHandler(logger));
  return app;
}
