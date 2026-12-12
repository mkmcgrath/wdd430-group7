import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { EnvError, loadEnv, raceTimingsFromEnv, type Env } from './config/env.js';
import { createAuthService } from './auth/authService.js';
import { createSessionResolver } from './auth/session.js';
import { createPassageService } from './passages/passageService.js';
import { createRaceService } from './races/raceService.js';
import { createRealtimeServer } from './realtime/server.js';
import { createPassageSelector } from './realtime/passages.js';
import { createPingDb, createPrisma } from './db/prisma.js';
import { createLogger } from './logger.js';
import { registerGracefulShutdown } from './shutdown.js';
import { createPracticeResultService } from './races/practiceResultService.js';
import { createRaceDetailService } from './races/raceDetailService.js';
import { createStatsService } from './stats/statsService.js';

function readEnvOrExit(): Env {
  try {
    return loadEnv();
  } catch (err: unknown) {
    // Fail fast (NFR-SEC-8). The message names bad variables but never their values.
    console.error(err instanceof EnvError ? err.message : err);
    process.exit(1);
  }
}

const env = readEnvOrExit();
const logger = createLogger(env.LOG_LEVEL);

const prisma = createPrisma(env.DATABASE_URL);

// Same relative path from src/ (tsx) and dist/ (node): server/<src|dist>/ → client/dist
const clientDistDir = fileURLToPath(new URL('../../client/dist', import.meta.url));
const hasClientBuild = existsSync(clientDistDir);
if (!hasClientBuild && env.NODE_ENV === 'production') {
  logger.warn({ clientDistDir }, 'client build not found; only the API will be served');
}

const resolveSession = createSessionResolver(prisma);

const app = createApp({
  logger,
  pingDb: createPingDb(prisma),
  trustProxy: env.NODE_ENV === 'production',
  authService: createAuthService(prisma),
  passageService: createPassageService(prisma),
  practiceResults: createPracticeResultService(prisma),
  raceDetails: createRaceDetailService(prisma),
  stats: createStatsService(prisma),
  resolveSession,
  secureCookies: env.NODE_ENV === 'production',
  ...(hasClientBuild ? { clientDistDir } : {}),
});

const server = createServer(app);
const realtime = createRealtimeServer(server, {
  logger,
  resolveSession,
  selectPassage: createPassageSelector(prisma),
  onCompleted: createRaceService(prisma).saveDuel,
  timings: raceTimingsFromEnv(env),
  trustProxy: env.NODE_ENV === 'production',
});
registerGracefulShutdown(server, logger, [
  { name: 'socket.io', close: realtime.close },
  { name: 'prisma', close: () => prisma.$disconnect() },
]);

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'server listening');
});
