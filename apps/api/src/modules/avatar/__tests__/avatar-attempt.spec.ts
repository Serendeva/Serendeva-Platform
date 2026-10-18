import { describe, expect, it } from 'vitest';
import { settleFailedAttempt } from '../avatar-attempt';

interface Row {
  id: string;
  status: string;
  meshKey: string | null;
  jobId: string | null;
  errorMessage: string | null;
}

type Where = { id: string; status?: string; jobId?: string; meshKey?: { not: null } | null };

/** Minimal in-memory `avatar.updateMany` that honours the `where` conditions the helper uses. */
function makeDb(rows: Row[]) {
  const matches = (row: Row, where: Where): boolean =>
    row.id === where.id &&
    (where.status === undefined || row.status === where.status) &&
    (where.jobId === undefined || row.jobId === where.jobId) &&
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
