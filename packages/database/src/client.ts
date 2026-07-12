import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

/**
 * Build a Postgres driver adapter (Prisma 7's pure-TS engine — no bundled binary).
 * Falls back to DATABASE_URL from the environment.
 */
export function createPrismaAdapter(
  connectionString: string = process.env.DATABASE_URL ?? "",
): PrismaPg {
  return new PrismaPg(connectionString);
}

/**
 * Singleton PrismaClient. Reused across hot-reloads in dev to avoid exhausting
 * connections (each `new PrismaClient()` opens its own pool).
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: createPrismaAdapter(),
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "warn", "error"]
        : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
