import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

// Prisma 7 config: the migration/CLI connection URL lives here (no longer in schema).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: env('DATABASE_URL'),
  },
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
});
