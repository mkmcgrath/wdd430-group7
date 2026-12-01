import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 no longer reads .env by itself. Load the repo-root .env if there is one
// (local dev); in CI and on Render the variables are already in the environment.
const rootEnv = new URL('../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx --conditions=@keyclashr/source prisma/seed.ts',
  },
  // The CLI (migrate, db seed) uses the direct, non-pooled URL (§18.2). It is optional here so
  // `prisma generate` works without a database; migrate commands fail clearly if it is missing.
  datasource: { url: process.env.DIRECT_URL ?? '' },
});
