// `npm run db:seed` (via `prisma db seed`). Idempotent: safe to run any number of times (§7.6).
import { readFile } from 'node:fs/promises';
import { parseSeedPassages, seedPassages } from '../src/db/passages.js';
import { createPrisma } from '../src/db/prisma.js';

const SEED_FILE = new URL('./seed-data/passages.json', import.meta.url);

async function main(): Promise<void> {
  // Same URL the CLI used for migrations (prisma.config.ts loads .env).
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (url === undefined || url === '') throw new Error('DIRECT_URL (or DATABASE_URL) is required');

  const data: unknown = JSON.parse(await readFile(SEED_FILE, 'utf8'));
  const passages = parseSeedPassages(data);

  const prisma = createPrisma(url);
  try {
    const { created, updated, unchanged } = await seedPassages(prisma, passages);
    console.log(
      `Seeded ${passages.length} passages: ${created} created, ${updated} updated, ${unchanged} unchanged`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
