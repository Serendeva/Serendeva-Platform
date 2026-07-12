import { PrismaClient } from '@prisma/client';

/**
 * Singleton PrismaClient. Reused across hot-reloads in dev to avoid exhausting
 * connections (each `new PrismaClient()` opens its own pool).
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['query', 'warn', 'error']
        : ['warn', 'error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
