import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

/**
 * Build a Postgres driver adapter (Prisma 7's pure-TS engine — no bundled binary).
 * Falls back to DATABASE_URL from the environment.
 */
export function createPrismaAdapter(
  connectionString: string = process.env.DATABASE_URL ?? '',
): PrismaPg {
  if (!connectionString) {
    // An empty connectionString isn't rejected by PrismaPg/pg -- it silently falls back to
    // PG*-env/OS defaults with no password, surfacing much later as an opaque
    // "SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string" on first query.
    // Fail loud here instead.
    throw new Error('DATABASE_URL is not set -- cannot create a Postgres connection.');
  }
  return new PrismaPg(connectionString);
}

/**
 * Singleton PrismaClient. Reused across hot-reloads in dev to avoid exhausting
 * connections (each `new PrismaClient()` opens its own pool).
 *
 * Constructed lazily (on first property access, via the Proxy below) rather than
 * at module load -- merely importing this module (as `prisma.service.ts` does,
 * for the `PrismaClient`/`createPrismaAdapter` symbols) must not require
 * `DATABASE_URL` to be set. Eager construction previously meant any file that
 * transitively imported this module -- even fully-mocked unit tests that never
 * touch a real database -- required a real connection string just to import it.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Module-scoped cache: guarantees a single instance per process regardless of
// NODE_ENV. `globalForPrisma` additionally survives this *module* itself being
// re-evaluated across dev hot-reloads (a fresh module instance would otherwise
// reset this `let` back to undefined); it's skipped in production since there's
// no hot-reload there and stashing a live PrismaClient on `globalThis` outside
// dev has no benefit.
let cachedInstance: PrismaClient | undefined;

function getPrismaSingleton(): PrismaClient {
  if (cachedInstance) return cachedInstance;

  cachedInstance =
    globalForPrisma.prisma ??
    new PrismaClient({
      adapter: createPrismaAdapter(),
      log: process.env.NODE_ENV === 'development' ? ['query', 'warn', 'error'] : ['warn', 'error'],
    });

  if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = cachedInstance;
  }
  return cachedInstance;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    return Reflect.get(getPrismaSingleton(), prop, receiver);
  },
});
