import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runAccountCommand } from '../src/cli/account';
import { ConfigModule } from '../src/config/config.module';
import { PrismaModule } from '../src/infrastructure/database/prisma.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

const EMAIL = 'cli@e2e-account-cli.test';

// Requires local Postgres + Redis (docker compose up -d postgres redis).
describe('account command (e2e, #310)', () => {
  let prisma: PrismaService;
  let close: () => Promise<void>;
  const lines: string[] = [];
  const print = (line: string): void => {
    lines.push(line);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule, PrismaModule],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    close = () => moduleRef.close();
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: EMAIL } });
    await close?.();
  });

  beforeEach(async () => {
    lines.length = 0;
    await prisma.user.deleteMany({ where: { email: EMAIL } });
    await prisma.user.create({
      data: { email: EMAIL, firstName: 'C', lastName: 'L', passwordHash: 'x', isVerified: true },
    });
  });

  it('suspends an account by email, then lifts it', async () => {
    expect(await runAccountCommand(['suspend', EMAIL], print)).toBe(0);
    let user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.suspendedAt).not.toBeNull();
    expect(user.isActive).toBe(false);

    expect(await runAccountCommand(['lift', EMAIL], print)).toBe(0);
    user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.suspendedAt).toBeNull();
    expect(user.isActive).toBe(true);
    expect(lines.join('\n')).toContain('suspended');
  });

  it("forgets the account's phones even though no API process hears it", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    await prisma.pushToken.create({
      data: { userId: user.id, token: 'ExponentPushToken[cli-e2e]', platform: 'IOS' },
    });

    expect(await runAccountCommand(['suspend', EMAIL], print)).toBe(0);

    expect(await prisma.pushToken.count({ where: { userId: user.id } })).toBe(0);
  });

  it('matches the address however it is typed', async () => {
    expect(await runAccountCommand(['suspend', '  CLI@E2E-Account-Cli.TEST '], print)).toBe(0);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.suspendedAt).not.toBeNull();
  });

  it('answers 1 for an address with no account, for suspend and lift alike', async () => {
    expect(await runAccountCommand(['suspend', 'nobody@e2e-account-cli.test'], print)).toBe(1);
    expect(await runAccountCommand(['lift', 'nobody@e2e-account-cli.test'], print)).toBe(1);
    expect(lines.filter((line) => /no account/i.test(line))).toHaveLength(2);
  });

  it('says so, and still answers 0, when a repeat or a lift changes nothing', async () => {
    expect(await runAccountCommand(['lift', EMAIL], print)).toBe(0);
    expect(lines.at(-1)).toMatch(/not switched off; nothing changed/);
    expect(await runAccountCommand(['suspend', EMAIL], print)).toBe(0);
    expect(await runAccountCommand(['suspend', EMAIL], print)).toBe(0);
    expect(lines.at(-1)).toMatch(/already suspended/);
  });

  it('warns that a lifted account stays off while its deletion is pending', async () => {
    await prisma.user.update({
      where: { email: EMAIL },
      data: { isActive: false, deletionRequestedAt: new Date() },
    });
    expect(await runAccountCommand(['suspend', EMAIL], print)).toBe(0);

    expect(await runAccountCommand(['lift', EMAIL], print)).toBe(0);

    expect(lines.at(-1)).toMatch(/deletion request is still pending/);
  });

  it.each([
    [[]],
    [['suspend']],
    [['suspend', '']],
    [['lift', '   ']],
    [['delete', EMAIL]],
    [['suspend', EMAIL, 'extra']],
  ])('answers 2 with the usage for %j', async (argv) => {
    expect(await runAccountCommand(argv, print)).toBe(2);
    expect(lines.join('\n')).toMatch(/usage/i);
  });
});
