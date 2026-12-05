import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

// E2E harness (§17.3, T-D-3). Owned by the CI/CD owner (§18.0): agree changes with them first.
//
// The tests run against the production build served by Express (`npm run build` first), on its
// own port and its own database, so a running dev server or your local dev data are not touched.

const isCI = Boolean(process.env.CI);
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

if (!existsSync(new URL('../server/dist/index.js', import.meta.url))) {
  throw new Error('No production build found. Run `npm run build` before `npm run test:e2e`.');
}

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${PORT}`;

// A separate database. `prisma migrate deploy` creates it on first run.
const databaseUrl =
  process.env.E2E_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/keyclashr_e2e';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: isCI ? 2 : undefined,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : [['list'], ['html']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Migrate and seed are idempotent, so this is safe on every run.
    command: 'npm run db:deploy && npm run db:seed && node server/dist/index.js',
    cwd: repoRoot,
    url: `${baseURL}/api/v1/health`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
    env: {
      NODE_ENV: 'test',
      PORT: String(PORT),
      LOG_LEVEL: 'warn',
      DATABASE_URL: databaseUrl,
      DIRECT_URL: databaseUrl,
      // Short timings so race flows finish quickly (§17.3).
      RACE_COUNTDOWN_MS: '500',
      DISCONNECT_GRACE_MS: '2000',
      RACE_TIME_CAP_MS: '20000',
    },
  },
});
