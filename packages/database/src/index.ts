// Re-export the generated Prisma namespace (PrismaClient, model types, enums like Role).
export * from '@prisma/client';
// Shared singleton instance + adapter factory (Prisma 7 driver adapter).
export { prisma, createPrismaAdapter } from './client';
