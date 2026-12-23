import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { runAccountCommand } from '../src/cli/account';
import { ConfigModule } from '../src/config/config.module';
import { PrismaModule } from '../src/infrastructure/database/prisma.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { LoggerEmailService } from '../src/modules/auth/services/email.service';

const EMAIL = 'cli@e2e-account-cli.test';
/** The flags every suspend and lift must carry (#315). */
const WHO = ['--reason', 'E2E reason', '--by', 'e2e-operator'];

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
    expect(await runAccountCommand(['suspend', EMAIL, ...WHO], print)).toBe(0);
    let user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.suspendedAt).not.toBeNull();
    expect(user.isActive).toBe(false);

    expect(await runAccountCommand(['lift', EMAIL, ...WHO], print)).toBe(0);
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

    expect(await runAccountCommand(['suspend', EMAIL, ...WHO], print)).toBe(0);

    expect(await prisma.pushToken.count({ where: { userId: user.id } })).toBe(0);
  });

  it('matches the address however it is typed', async () => {
    expect(await runAccountCommand(['suspend', '  CLI@E2E-Account-Cli.TEST ', ...WHO], print)).toBe(
      0,
    );
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.suspendedAt).not.toBeNull();
  });

  it('answers 1 for an address with no account, for suspend and lift alike', async () => {
    expect(await runAccountCommand(['suspend', 'nobody@e2e-account-cli.test', ...WHO], print)).toBe(
      1,
    );
    expect(await runAccountCommand(['lift', 'nobody@e2e-account-cli.test', ...WHO], print)).toBe(1);
    expect(lines.filter((line) => /no account/i.test(line))).toHaveLength(2);
  });

  it('says so, and still answers 0, when a repeat or a lift changes nothing', async () => {
    expect(await runAccountCommand(['lift', EMAIL, ...WHO], print)).toBe(0);
    expect(lines.at(-1)).toMatch(/not switched off; nothing changed/);
    expect(await runAccountCommand(['suspend', EMAIL, ...WHO], print)).toBe(0);
    expect(await runAccountCommand(['suspend', EMAIL, ...WHO], print)).toBe(0);
    expect(lines.at(-1)).toMatch(/already suspended/);
  });

  it('warns that a lifted account stays off while its deletion is pending', async () => {
    await prisma.user.update({
      where: { email: EMAIL },
      data: { isActive: false, deletionRequestedAt: new Date() },
    });
    expect(await runAccountCommand(['suspend', EMAIL, ...WHO], print)).toBe(0);

    expect(await runAccountCommand(['lift', EMAIL, ...WHO], print)).toBe(0);

    expect(lines.at(-1)).toMatch(/deletion request is still pending/);
  });

  it('records the reason and the operator (#315)', async () => {
    expect(
      await runAccountCommand(
        ['suspend', EMAIL, '--reason', '  Spam in garment names ', '--by', ' dimath '],
        print,
      ),
    ).toBe(0);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    const events = await prisma.operatorEvent.findMany({ where: { userId: user.id } });
    expect(events).toMatchObject([
      { action: 'SUSPENDED', reason: 'Spam in garment names', actor: 'dimath' },
    ]);
  });

  it('answers 4 when the account is suspended but the notice email could not be sent (#315)', async () => {
    const send = vi
      .spyOn(LoggerEmailService.prototype, 'sendAccountSuspendedEmail')
      .mockRejectedValueOnce(new Error('provider down'));

    expect(await runAccountCommand(['suspend', EMAIL, ...WHO], print)).toBe(4);

    send.mockRestore();
    expect(lines.at(-1)).toMatch(/notice email could not be sent/i);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.suspendedAt).not.toBeNull();
  });

  it('refuses, with exit 3, to lift an account the purge is erasing (#315)', async () => {
    expect(await runAccountCommand(['suspend', EMAIL, ...WHO], print)).toBe(0);
    await prisma.user.update({ where: { email: EMAIL }, data: { purgeStartedAt: new Date() } });

    expect(await runAccountCommand(['lift', EMAIL, ...WHO], print)).toBe(3);

    expect(lines.at(-1)).toMatch(/being erased by the nightly purge; nothing was changed/);
  });

  it('says a second lift sends nothing when the "active again" email failed (#315)', async () => {
    expect(await runAccountCommand(['suspend', EMAIL, ...WHO], print)).toBe(0);
    const send = vi
      .spyOn(LoggerEmailService.prototype, 'sendAccountRestoredEmail')
      .mockRejectedValueOnce(new Error('provider down'));

    expect(await runAccountCommand(['lift', EMAIL, ...WHO], print)).toBe(4);

    send.mockRestore();
    expect(lines.at(-1)).toMatch(/A second lift sends nothing: tell the owner another way/);
  });

  it('requests erasure, and says when the purge will erase the account (#315)', async () => {
    expect(await runAccountCommand(['erase', EMAIL, ...WHO], print)).toBe(0);

    expect(lines.at(-1)).toMatch(
      /erasure requested\. It is off now and is erased on or after \d{1,2} \w+ \d{4}\./,
    );
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.isActive).toBe(false);
    expect(user.deletionRequestedAt).not.toBeNull();
  });

  it('writes the data export, and nothing else, to the output (#315)', async () => {
    expect(await runAccountCommand(['export', EMAIL, ...WHO], print)).toBe(0);

    expect(lines).toHaveLength(1);
    const file = JSON.parse(lines[0] ?? '') as {
      user: { email: string };
      operatorEvents: unknown[];
    };
    expect(file.user.email).toBe(EMAIL);
    expect(file.operatorEvents).toEqual([
      { action: 'EXPORTED', reason: 'E2E reason', createdAt: expect.any(String) },
    ]);
  });

  it('answers 1 for erase and export of an address with no account', async () => {
    expect(await runAccountCommand(['erase', 'nobody@e2e-account-cli.test', ...WHO], print)).toBe(
      1,
    );
    expect(await runAccountCommand(['export', 'nobody@e2e-account-cli.test', ...WHO], print)).toBe(
      1,
    );
  });

  it.each([
    [[]],
    [['suspend']],
    [['suspend', '', ...WHO]],
    [['lift', '   ', ...WHO]],
    [['delete', EMAIL, ...WHO]],
    [['suspend', EMAIL, 'extra', ...WHO]],
    [['suspend', EMAIL]],
    [['suspend', EMAIL, '--by', 'e2e-operator']],
    [['lift', EMAIL, '--reason', 'Appeal accepted']],
    [['suspend', EMAIL, '--reason', '   ', '--by', 'e2e-operator']],
    [['suspend', EMAIL, '--reason', 'x'.repeat(501), '--by', 'e2e-operator']],
    [['suspend', EMAIL, '--reason', 'Spam', '--by', 'y'.repeat(101)]],
    [['suspend', EMAIL, '--reason', 'line one\nline two', '--by', 'e2e-operator']],
    [['suspend', EMAIL, ...WHO, '--force']],
    [['suspend', EMAIL, ...WHO, '--reason', 'A second reason']],
    [['suspend', EMAIL, ...WHO, '--by', 'someone-else']],
    [['suspend', EMAIL, '--reason', 'Looks fine\u202Eenil', '--by', 'e2e-operator']],
    [['suspend', EMAIL, '--reason', 'line one\u2028line two', '--by', 'e2e-operator']],
    [['suspend', EMAIL, '--reason', 'zero\u200Bwidth', '--by', 'e2e-operator']],
    [['erase', EMAIL]],
    [['export', EMAIL, '--reason', 'Access request']],
  ])('answers 2 with the usage for %j', async (argv) => {
    expect(await runAccountCommand(argv, print)).toBe(2);
    expect(lines.join('\n')).toMatch(/usage/i);
  });
});
