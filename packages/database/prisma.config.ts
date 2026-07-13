import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Prisma 7 config: the migration/CLI connection URL lives here (no longer in schema).
// Read process.env directly (not Prisma's `env()` helper) so it works both from a
// local packages/database/.env AND from ambient CI env vars (no .env file present).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: process.env.DATABASE_URL,
  },
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
});
