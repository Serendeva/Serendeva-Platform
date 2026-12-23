import { createHmac, createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { UserPurgeHandler } from '../handlers/user-purge.handler';
import {
  PURGE_BATCH_SIZE,
  PURGE_CLAIM_STALE_MS,
  PURGE_REDIS_KEYS,
  userPurgePrefixes,
  workerPurgePrefixes,
} from '../platform.constants';

const NOW = new Date('2026-12-01T03:30:00.000Z');
const DAY = 86_400_000;
const SECRET = 'tombstone-secret-of-at-least-32-bytes!!';

interface Opts {
  claimed?: boolean | ((id: string) => boolean);
  dueBatches?: string[][];
  r2Fails?: string;
  workerR2Fails?: boolean;
  email?: string | null;
  secret?: string;
  pending?: number;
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
      findMany: vi.fn(async (_args?: { where: { id?: { notIn: string[] } } }) =>
        (batches.shift() ?? []).map((id) => ({ id })),
      ),
      count: vi.fn(async () => opts.pending ?? 0),
      updateMany: vi.fn(
        async (args: { where: { id: string }; data?: { purgeStartedAt?: Date } }) => {
          calls.push('claim');
          const ok =
            typeof opts.claimed === 'function'
              ? opts.claimed(args.where.id)
              : (opts.claimed ?? true);
          return { count: ok ? 1 : 0 };
        },
      ),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => {
      calls.push('db:begin');
      const out = await fn(tx);
      calls.push('db:commit');
      return out;
    }),
  };
  const calendar = {
    disconnectForErasure: vi.fn(async () => {
      calls.push('google');
    }),
  };
  const storage = {
    deletePrefix: vi.fn(async (prefix: string) => {
      calls.push(`r2:${prefix}`);
      if (opts.r2Fails && prefix.startsWith(opts.r2Fails)) throw new Error('r2 down');
    }),
  };
  const workerStorage = {
    deletePrefix: vi.fn(async (prefix: string) => {
      calls.push(`worker:${prefix}`);
      if (opts.workerR2Fails) throw new Error('worker bucket down');
    }),
  };
  const redis = {
    unlink: vi.fn(async (..._keys: string[]) => {
      calls.push('redis');
      return 3;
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
    workerStorage as never,
    cache as never,
    calendar as never,
    config as never,
  );
  return { handler, prisma, tx, storage, workerStorage, redis, calendar, calls };
}

describe('UserPurgeHandler.purgeUser', () => {
  it('claims the account before touching anything, and does nothing if someone else holds the claim', async () => {
    const { handler, calls, storage, calendar } = setup({ claimed: false });
    await expect(handler.purgeUser('usr_1', NOW)).resolves.toBe(false);
    expect(calls).toEqual(['claim']);
    expect(storage.deletePrefix).not.toHaveBeenCalled();
    expect(calendar.disconnectForErasure).not.toHaveBeenCalled();
  });

  it('claims only a deactivated account whose 30-day grace has passed or that was suspended 12 months ago, and a stale or absent claim', async () => {
    const { handler, prisma } = setup();
    await handler.purgeUser('usr_1', NOW);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'usr_1',
        isActive: false,
        AND: [
          {
            OR: [
              { deletionRequestedAt: { lte: new Date(NOW.getTime() - 30 * DAY) } },
              // Suspended for 12 months and never lifted (#315).
              { suspendedAt: { lte: new Date(NOW.getTime() - 365 * DAY) } },
            ],
          },
          {
            OR: [
              { purgeStartedAt: null },
              { purgeStartedAt: { lt: new Date(NOW.getTime() - PURGE_CLAIM_STALE_MS) } },
            ],
          },
        ],
      },
      data: { purgeStartedAt: expect.any(Date) },
    });
  });

  it('stamps the claim with the time it is made, so a long run does not leave its later claims already stale', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-01T05:00:00.000Z'));
      const { handler, prisma } = setup();
      await handler.purgeUser('usr_1', NOW); // NOW is the run's start, two hours earlier
      const call = prisma.user.updateMany.mock.calls[0]?.[0];
      expect(call?.data?.purgeStartedAt?.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });

  it('erases in the documented order: Google grant, R2, Redis, then one database transaction', async () => {
    const { handler, calls } = setup();
    await handler.purgeUser('usr_1', NOW);
    const r2 = [
      ...userPurgePrefixes('usr_1').map((p) => `r2:${p}`),
      ...workerPurgePrefixes('usr_1').map((p) => `worker:${p}`),
    ];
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

  it("also erases the account's folders in the AI worker's bucket", () => {
    expect(workerPurgePrefixes('usr_1')).toEqual(['users/usr_1/', 'tmp/body-photos/usr_1/']);
  });

  it("deletes those folders from the worker's bucket on a purge, not only from the assets bucket", async () => {
    const { handler, workerStorage } = setup();

    await handler.purgeUser('usr_1', NOW);

    expect(workerStorage.deletePrefix.mock.calls.map((c) => c[0])).toEqual(
      workerPurgePrefixes('usr_1'),
    );
  });

  it("leaves the database untouched when the worker's bucket cannot be cleared", async () => {
    const { handler, tx, calls } = setup({ workerR2Fails: true });

    await expect(handler.purgeUser('usr_1', NOW)).rejects.toThrow('worker bucket down');

    expect(calls).not.toContain('db:begin');
    expect(tx.user.delete).not.toHaveBeenCalled();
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
      create: { emailHash: expected, deletedAt: expect.any(Date) },
      // Re-registered and erased again: keep the date of the first erasure.
      update: {},
    });
    // Not a plain hash anyone could brute-force from a list of emails.
    const plain = createHash('sha256').update('ada@example.com').digest('hex');
    expect(expected).not.toBe(plain);
  });

  it('refuses a secret too short to be a key (a copied placeholder), before claiming anything', async () => {
    const { handler, calls } = setup({ secret: 'change-me-dev-tombstone-secret' });
    await expect(handler.purgeUser('usr_1', NOW)).rejects.toThrow(/TOMBSTONE/);
    expect(calls).toEqual([]);
  });

  it('refuses to write a tombstone without the secret, before claiming anything', async () => {
    const { handler, calls } = setup({ secret: '' });
    await expect(handler.purgeUser('usr_1', NOW)).rejects.toThrow(/TOMBSTONE/);
    expect(calls).toEqual([]);
  });

  it("deletes exactly this user's own Redis keys, with no scan over the keyspace", async () => {
    const { handler, redis } = setup();
    await handler.purgeUser('usr_1', NOW);
    expect(redis.unlink).toHaveBeenCalledTimes(1);
    expect(redis.unlink.mock.calls[0]).toEqual(PURGE_REDIS_KEYS.map((key) => key('usr_1')));
    expect(redis.unlink.mock.calls[0]).toContain('rl:login-fail:usr_1');
    expect(redis.unlink.mock.calls[0]).toContain('auth:pwreset:usr_1');
  });

  it('never builds a key from an id that is not a plain id', async () => {
    const { handler, redis, calls } = setup();
    await expect(handler.purgeUser('usr_*', NOW)).rejects.toThrow(/id/i);
    expect(redis.unlink).not.toHaveBeenCalled();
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
    await expect(handler.purgeDue(NOW)).resolves.toEqual({
      purged: 2,
      skipped: 0,
      failed: 0,
      pending: 0,
    });
  });

  it('looks only at deactivated accounts past the 30-day grace or suspended for 12 months, oldest request first', async () => {
    const { handler, prisma } = setup();
    await handler.purgeDue(NOW);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: {
        isActive: false,
        AND: [
          {
            OR: [
              { deletionRequestedAt: { lte: new Date(NOW.getTime() - 30 * DAY) } },
              // Suspended for 12 months and never lifted (#315).
              { suspendedAt: { lte: new Date(NOW.getTime() - 365 * DAY) } },
            ],
          },
          {
            OR: [
              { purgeStartedAt: null },
              { purgeStartedAt: { lt: new Date(NOW.getTime() - PURGE_CLAIM_STALE_MS) } },
            ],
          },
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
    expect(result).toEqual({ purged: 1, skipped: 0, failed: 1, pending: 0 });
    expect(storage.deletePrefix.mock.calls.filter((c) => c[0] === 'users/a/')).toHaveLength(1);
  });

  it('does not let accounts that failed before their claim fill the whole batch and starve the rest', async () => {
    const { handler, prisma } = setup({ dueBatches: [['a'], ['a', 'b'], []], r2Fails: 'users/a/' });
    await handler.purgeDue(NOW);
    const wheres = prisma.user.findMany.mock.calls.map((c) => c[0]?.where.id);
    expect(wheres[0]).toBeUndefined();
    expect(wheres[1]).toEqual({ notIn: ['a'] });
  });

  it('counts accounts another run already holds as skipped', async () => {
    const { handler } = setup({ dueBatches: [['a', 'b']], claimed: (id) => id === 'a' });
    await expect(handler.purgeDue(NOW)).resolves.toEqual({
      purged: 1,
      skipped: 1,
      failed: 0,
      pending: 0,
    });
  });

  it('fails the job when any account failed, so BullMQ retries it and the error is logged', async () => {
    const { handler } = setup({ dueBatches: [['a']], r2Fails: 'users/' });
    await expect(handler.handle({} as never)).rejects.toThrow(/failed for 1 accounts/);
  });

  it('reports accounts that are claimed but not erased, and fails the job for them so the alert fires', async () => {
    // A failure after the claim leaves the claim fresh, so BullMQ's retry five seconds later skips the
    // account and would finish "successfully" without this check.
    const { handler } = setup({ pending: 2 });
    await expect(handler.purgeDue(NOW)).resolves.toMatchObject({ pending: 2 });
    await expect(handler.handle({} as never)).rejects.toThrow(/2 .*not .*erased/i);
  });

  it('does not fail the job when nothing is due', async () => {
    const { handler } = setup();
    await expect(handler.handle({} as never)).resolves.toEqual({
      purged: 0,
      skipped: 0,
      failed: 0,
      pending: 0,
    });
  });
});
