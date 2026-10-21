import { createHmac, createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { UserPurgeHandler } from '../handlers/user-purge.handler';
import {
  PURGE_BATCH_SIZE,
  PURGE_CLAIM_STALE_MS,
  PURGE_REDIS_PATTERNS,
  userPurgePrefixes,
} from '../platform.constants';

const NOW = new Date('2026-12-01T03:30:00.000Z');
const DAY = 86_400_000;
const SECRET = 'tombstone-secret';

interface Opts {
  claimed?: boolean | ((id: string) => boolean);
  dueBatches?: string[][];
  r2Fails?: string;
  email?: string | null;
  secret?: string;
}

function setup(opts: Opts = {}) {
  const calls: string[] = [];
  const batches = [...(opts.dueBatches ?? [])];
  const tx = {
    user: {
      findUnique: vi.fn(async () =>
        opts.email === null ? null : { email: opts.email ?? 'Ada@Example.com' },
      ),
      delete: vi.fn(async () => {
        calls.push('db:user.delete');
        return {};
      }),
    },
    deletedAccount: {
      upsert: vi.fn(async () => {
        calls.push('db:tombstone');
        return {};
      }),
    },
    catalogEvent: {
      updateMany: vi.fn(async () => {
        calls.push('db:anonymize');
        return { count: 2 };
      }),
    },
    processingJob: {
      deleteMany: vi.fn(async () => {
        calls.push('db:jobs');
        return { count: 3 };
      }),
    },
  };
  const prisma = {
    user: {
      findMany: vi.fn(async () => (batches.shift() ?? []).map((id) => ({ id }))),
      updateMany: vi.fn(async (args: { where: { id: string } }) => {
        calls.push('claim');
        const ok =
          typeof opts.claimed === 'function' ? opts.claimed(args.where.id) : (opts.claimed ?? true);
        return { count: ok ? 1 : 0 };
      }),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => {
      calls.push('db:begin');
      const out = await fn(tx);
      calls.push('db:commit');
      return out;
    }),
  };
  const calendar = {
    disconnect: vi.fn(async () => {
      calls.push('google');
    }),
  };
  const storage = {
    deletePrefix: vi.fn(async (prefix: string) => {
      calls.push(`r2:${prefix}`);
      if (opts.r2Fails && prefix.startsWith(opts.r2Fails)) throw new Error('r2 down');
    }),
  };
  const redis = {
    scan: vi.fn(async () => ['0', ['k1', 'k2']] as [string, string[]]),
    unlink: vi.fn(async () => {
      calls.push('redis');
      return 2;
    }),
  };
  const cache = { client: redis };
  const config = {
    get: (key: string) =>
      key === 'platform.tombstoneSecret' ? (opts.secret ?? SECRET) : undefined,
  };
  const handler = new UserPurgeHandler(
    prisma as never,
    storage as never,
    cache as never,
    calendar as never,
    config as never,
  );
  return { handler, prisma, tx, storage, redis, calendar, calls };
}

describe('UserPurgeHandler.purgeUser', () => {
  it('claims the account before touching anything, and does nothing if someone else holds the claim', async () => {
    const { handler, calls, storage, calendar } = setup({ claimed: false });
    await expect(handler.purgeUser('usr_1', NOW)).resolves.toBe(false);
    expect(calls).toEqual(['claim']);
    expect(storage.deletePrefix).not.toHaveBeenCalled();
    expect(calendar.disconnect).not.toHaveBeenCalled();
  });

  it('claims only a deactivated account whose 30-day grace has passed, and a stale or absent claim', async () => {
    const { handler, prisma } = setup();
    await handler.purgeUser('usr_1', NOW);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'usr_1',
        isActive: false,
        deletionRequestedAt: { lte: new Date(NOW.getTime() - 30 * DAY) },
        OR: [
          { purgeStartedAt: null },
          { purgeStartedAt: { lt: new Date(NOW.getTime() - PURGE_CLAIM_STALE_MS) } },
        ],
      },
      data: { purgeStartedAt: NOW },
    });
  });

  it('erases in the documented order: Google grant, R2, Redis, then one database transaction', async () => {
    const { handler, calls } = setup();
    await handler.purgeUser('usr_1', NOW);
    const r2 = userPurgePrefixes('usr_1').map((p) => `r2:${p}`);
    const idx = (c: string): number => calls.indexOf(c);
    expect(idx('claim')).toBeLessThan(idx('google'));
    expect(idx('google')).toBeLessThan(idx(r2[0] ?? ''));
    expect(idx(r2[r2.length - 1] ?? '')).toBeLessThan(idx('redis'));
    expect(calls.lastIndexOf('redis')).toBeLessThan(idx('db:begin'));
  });

  it('deletes the user folder and the transient body-photo and export folders', () => {
    expect(userPurgePrefixes('usr_1')).toEqual([
      'users/usr_1/',
      'tmp/body-photos/usr_1/',
      'tmp/exports/usr_1/',
    ]);
  });

  it('leaves the database untouched and the claim in place when R2 fails, so the next run finishes it', async () => {
    const { handler, tx, calls } = setup({ r2Fails: 'users/' });
    await expect(handler.purgeUser('usr_1', NOW)).rejects.toThrow('r2 down');
    expect(calls).not.toContain('db:begin');
    expect(tx.user.delete).not.toHaveBeenCalled();
  });

  it('erases everything database-side in a single transaction: anonymize events, drop jobs, tombstone, delete user', async () => {
    const { handler, prisma, tx } = setup();
    await handler.purgeUser('usr_1', NOW);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.catalogEvent.updateMany).toHaveBeenCalledWith({
      where: { userId: 'usr_1' },
      data: { userId: null },
    });
    expect(tx.processingJob.deleteMany).toHaveBeenCalledWith({ where: { userId: 'usr_1' } });
    expect(tx.user.delete).toHaveBeenCalledWith({ where: { id: 'usr_1' } });
  });

  it('keeps only a keyed hash of the lowercased email and the deletion time as the tombstone', async () => {
    const { handler, tx } = setup({ email: 'Ada@Example.com' });
    await handler.purgeUser('usr_1', NOW);
    const expected = createHmac('sha256', SECRET).update('ada@example.com').digest('hex');
    expect(tx.deletedAccount.upsert).toHaveBeenCalledWith({
      where: { emailHash: expected },
      create: { emailHash: expected, deletedAt: NOW },
      update: { deletedAt: NOW },
    });
    // Not a plain hash anyone could brute-force from a list of emails.
    const plain = createHash('sha256').update('ada@example.com').digest('hex');
    expect(expected).not.toBe(plain);
  });

  it('refuses to write a tombstone without the secret, before claiming anything', async () => {
    const { handler, calls } = setup({ secret: '' });
    await expect(handler.purgeUser('usr_1', NOW)).rejects.toThrow(/TOMBSTONE/);
    expect(calls).toEqual([]);
  });

  it("only scans Redis for this user's own keys", async () => {
    const { handler, redis } = setup();
    await handler.purgeUser('usr_1', NOW);
    const patterns = redis.scan.mock.calls.map((c) => (c as unknown[])[2]);
    expect(patterns).toEqual(PURGE_REDIS_PATTERNS.map((p) => p('usr_1')));
    expect(patterns).toContain('idem:usr_1:*');
    expect(patterns).toContain('rl:login-fail:usr_1');
  });

  it('never builds a Redis pattern from an id that could match other users', async () => {
    const { handler, redis, calls } = setup();
    await expect(handler.purgeUser('usr_*', NOW)).rejects.toThrow(/id/i);
    expect(redis.scan).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it('treats an account whose row is already gone as finished (a re-run after a crash)', async () => {
    const { handler, tx } = setup({ email: null });
    await expect(handler.purgeUser('usr_1', NOW)).resolves.toBe(true);
    expect(tx.user.delete).not.toHaveBeenCalled();
  });
});

describe('UserPurgeHandler.purgeDue', () => {
  it('purges every account that is due and reports the counts', async () => {
    const { handler } = setup({ dueBatches: [['a', 'b']] });
    await expect(handler.purgeDue(NOW)).resolves.toEqual({ purged: 2, skipped: 0, failed: 0 });
  });

  it('looks only at deactivated accounts past the 30-day grace, oldest request first', async () => {
    const { handler, prisma } = setup();
    await handler.purgeDue(NOW);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: {
        isActive: false,
        deletionRequestedAt: { lte: new Date(NOW.getTime() - 30 * DAY) },
        OR: [
          { purgeStartedAt: null },
          { purgeStartedAt: { lt: new Date(NOW.getTime() - PURGE_CLAIM_STALE_MS) } },
        ],
      },
      select: { id: true },
      orderBy: { deletionRequestedAt: 'asc' },
      take: PURGE_BATCH_SIZE,
    });
  });

  it('keeps going past an account that fails, and does not retry it within the same run', async () => {
    const { handler, storage } = setup({
      dueBatches: [['a', 'b'], ['a'], []],
      r2Fails: 'users/a/',
    });
    const result = await handler.purgeDue(NOW);
    expect(result).toEqual({ purged: 1, skipped: 0, failed: 1 });
    expect(storage.deletePrefix.mock.calls.filter((c) => c[0] === 'users/a/')).toHaveLength(1);
  });

  it('counts accounts another run already holds as skipped', async () => {
    const { handler } = setup({ dueBatches: [['a', 'b']], claimed: (id) => id === 'a' });
    await expect(handler.purgeDue(NOW)).resolves.toEqual({ purged: 1, skipped: 1, failed: 0 });
  });

  it('fails the job when any account failed, so BullMQ retries it and the error is logged', async () => {
    const { handler } = setup({ dueBatches: [['a']], r2Fails: 'users/' });
    await expect(handler.handle({} as never)).rejects.toThrow(/1 of 1/);
  });

  it('does not fail the job when nothing is due', async () => {
    const { handler } = setup();
    await expect(handler.handle({} as never)).resolves.toEqual({
      purged: 0,
      skipped: 0,
      failed: 0,
    });
  });
});
