import 'dotenv/config';
import { PrismaClient, Role } from '@prisma/client';
import { createPrismaAdapter } from '../src/client';

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

async function main(): Promise<void> {
  // Placeholder accounts for local dev only. passwordHash is NOT a usable credential —
  // real auth (Argon2id hashing) lands with the auth module (Phase 1).
  await prisma.user.upsert({
    where: { email: 'admin@serendeva.local' },
    update: {},
    create: {
      email: 'admin@serendeva.local',
      passwordHash: 'SEED_PLACEHOLDER_DO_NOT_USE',
      firstName: 'Admin',
      lastName: 'User',
      role: Role.SUPER_ADMIN,
      isVerified: true,
    },
  });

  await prisma.user.upsert({
    where: { email: 'demo@serendeva.local' },
    update: {},
    create: {
      email: 'demo@serendeva.local',
      passwordHash: 'SEED_PLACEHOLDER_DO_NOT_USE',
      firstName: 'Demo',
      lastName: 'Consumer',
      role: Role.CONSUMER,
      isVerified: true,
    },
  });

  console.warn('Seed complete: admin@serendeva.local, demo@serendeva.local');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err: unknown) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
