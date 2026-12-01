import { existsSync } from 'node:fs';
import { defineProject } from 'vitest/config';

// Integration tests read DATABASE_URL; load the repo-root .env for local runs.
// In CI the variables are already set and there is no .env file.
const rootEnv = new URL('../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineProject({
  resolve: { conditions: ['@keyclashr/source'] },
  ssr: { resolve: { conditions: ['@keyclashr/source'] } },
  test: {
    name: 'server',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
