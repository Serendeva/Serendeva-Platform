import { describe, expect, it } from 'vitest';
import { settleFailedAttempt } from '../avatar-attempt';

interface Row {
  id: string;
  status: string;
  meshKey: string | null;
  jobId: string | null;
  errorMessage: string | null;
  processedAt?: Date | null;
}

type Where = {
  id: string;
  status?: string;
  meshKey?: { not: null } | null;
  OR?: { jobId: string | null }[];
};

/** Minimal in-memory `avatar.updateMany` that honours the `where` conditions the helper uses. */
function makeDb(rows: Row[]) {
  const matches = (row: Row, where: Where): boolean =>
    row.id === where.id &&
    (where.status === undefined || row.status === where.status) &&
    (where.OR === undefined || where.OR.some((clause) => row.jobId === clause.jobId)) &&
    (where.meshKey === undefined ||
      (where.meshKey === null ? row.meshKey === null : row.meshKey !== null));
  return {
    avatar: {
      updateMany: async ({ where, data }: { where: Where; data: Partial<Row> }) => {
        const hit = rows.filter((row) => matches(row, where));
        hit.forEach((row) => Object.assign(row, data));
        return { count: hit.length };
      },
    },
  };
}

const row = (overrides: Partial<Row> = {}): Row => ({
  id: 'a_1',
  status: 'GENERATING',
  meshKey: null,
  jobId: 'job_2',
  errorMessage: null,
  ...overrides,
});

describe('settleFailedAttempt', () => {
  it('restores a previously usable avatar to READY (keeping its mesh) and records the failure', async () => {
    const rows = [row({ meshKey: 'users/u/avatar/a_1/model.glb' })];
    await settleFailedAttempt(makeDb(rows) as never, { avatarId: 'a_1', message: 'bad photo' });
    expect(rows[0]).toMatchObject({
      status: 'READY',
      meshKey: 'users/u/avatar/a_1/model.glb',
      errorMessage: 'bad photo',
    });
  });

  it('marks a first-ever attempt (no mesh yet) FAILED', async () => {
    const rows = [row()];
    await settleFailedAttempt(makeDb(rows) as never, { avatarId: 'a_1', message: 'bad photo' });
    expect(rows[0]).toMatchObject({ status: 'FAILED', errorMessage: 'bad photo' });
  });

  it.each(['READY', 'FAILED', 'PENDING'])(
    'leaves an avatar that is not mid-attempt (%s) untouched',
    async (status) => {
      const rows = [row({ status, meshKey: 'm.glb', errorMessage: null })];
      await settleFailedAttempt(makeDb(rows) as never, {
        avatarId: 'a_1',
        message: 'late failure',
      });
      expect(rows[0]).toMatchObject({ status, errorMessage: null });
    },
  );

  it('invalidates cached renders on restore: the worker may have overwritten the shared model key', async () => {
    const before = new Date('2026-10-01T10:00:00.000Z');
    const rows = [row({ meshKey: 'm.glb', processedAt: before })];
    await settleFailedAttempt(makeDb(rows) as never, { avatarId: 'a_1', message: 'm' });
    expect(rows[0]?.processedAt?.getTime()).toBeGreaterThan(before.getTime());
  });

  it('does not touch processedAt when there is no mesh to restore', async () => {
    const rows = [row({ processedAt: null })];
    await settleFailedAttempt(makeDb(rows) as never, { avatarId: 'a_1', message: 'm' });
    expect(rows[0]?.processedAt).toBeNull();
  });

  it('also settles an attempt whose job id has not been recorded on the avatar yet', async () => {
    const rows = [row({ meshKey: 'm.glb', jobId: null })];
    await settleFailedAttempt(makeDb(rows) as never, {
      avatarId: 'a_1',
      message: 'm',
      jobId: 'job_new',
    });
    expect(rows[0]?.status).toBe('READY');
  });

  it('ignores a failure from a superseded job when a jobId is given', async () => {
    const rows = [row({ meshKey: 'm.glb', jobId: 'job_new' })];
    await settleFailedAttempt(makeDb(rows) as never, {
      avatarId: 'a_1',
      message: 'old job failed',
      jobId: 'job_old',
    });
    expect(rows[0]).toMatchObject({ status: 'GENERATING', errorMessage: null });
  });

  it('settles the current job when its id matches', async () => {
    const rows = [row({ meshKey: 'm.glb', jobId: 'job_2' })];
    await settleFailedAttempt(makeDb(rows) as never, {
      avatarId: 'a_1',
      message: 'm',
      jobId: 'job_2',
    });
    expect(rows[0]?.status).toBe('READY');
  });

  it('is a harmless no-op when the avatar was deleted mid-flight', async () => {
    await expect(
      settleFailedAttempt(makeDb([]) as never, { avatarId: 'a_gone', message: 'x' }),
    ).resolves.toBeUndefined();
  });
});
