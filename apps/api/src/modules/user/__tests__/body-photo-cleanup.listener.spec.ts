import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BodyPhotoCleanupListener } from '../body-detect/body-photo-cleanup.listener';

interface StoredJob {
  readonly id: string;
  readonly userId: string;
  readonly type: string;
}

type TypeFilter = string | { readonly in: readonly string[] };

/** A processing-job table that answers `findFirst` the way the database would for these filters. */
function fakeJobs(rows: readonly StoredJob[]) {
  return {
    processingJob: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: { id: string; userId: string; type: TypeFilter };
        }): Promise<{ id: string } | null> => {
          const types = typeof where.type === 'string' ? [where.type] : where.type.in;
          const row = rows.find(
            (job) => job.id === where.id && job.userId === where.userId && types.includes(job.type),
          );
          return row ? { id: row.id } : null;
        },
      ),
    },
  };
}

function makeListener(rows: readonly StoredJob[]) {
  const prisma = fakeJobs(rows);
  // Body photos are staged in the AI worker's bucket, so that is the bucket this listener cleans.
  const workerStorage = { deletePrefix: vi.fn(async (_prefix: string) => 3) };
  const listener = new BodyPhotoCleanupListener(prisma as never, workerStorage as never);
  return { prisma, workerStorage, listener };
}

describe('BodyPhotoCleanupListener', () => {
  let deps: ReturnType<typeof makeListener>;
  beforeEach(() => {
    deps = makeListener([
      { id: 'job_scan', userId: 'usr_1', type: 'body:measure' },
      { id: 'job_avatar', userId: 'usr_1', type: 'avatar:generate' },
      { id: 'job_garment', userId: 'usr_1', type: 'garment:process' },
    ]);
  });

  it("deletes the scan's photo folder when a body:measure job ends", async () => {
    await deps.listener.onJobEnded({ jobId: 'job_scan', userId: 'usr_1' });
    expect(deps.workerStorage.deletePrefix).toHaveBeenCalledWith('tmp/body-photos/usr_1/job_scan/');
  });

  it("deletes the avatar request's photo folder when an avatar:generate job ends", async () => {
    await deps.listener.onJobEnded({ jobId: 'job_avatar', userId: 'usr_1' });
    expect(deps.workerStorage.deletePrefix).toHaveBeenCalledWith(
      'tmp/body-photos/usr_1/job_avatar/',
    );
  });

  it('leaves job types that carry no body photos alone', async () => {
    await deps.listener.onJobEnded({ jobId: 'job_garment', userId: 'usr_1' });
    expect(deps.workerStorage.deletePrefix).not.toHaveBeenCalled();
  });

  it("leaves another user's job alone", async () => {
    await deps.listener.onJobEnded({ jobId: 'job_avatar', userId: 'usr_2' });
    expect(deps.workerStorage.deletePrefix).not.toHaveBeenCalled();
  });

  it('swallows a storage failure (the nightly sweep retries) instead of throwing', async () => {
    deps.workerStorage.deletePrefix.mockRejectedValueOnce(new Error('r2 down'));
    await expect(
      deps.listener.onJobEnded({ jobId: 'job_scan', userId: 'usr_1' }),
    ).resolves.toBeUndefined();
  });

  it('refuses to build a delete-by-prefix from an odd id, so a short prefix cannot wipe other photos', async () => {
    const odd = makeListener([{ id: '../', userId: 'usr_1', type: 'body:measure' }]);
    await odd.listener.onJobEnded({ jobId: '../', userId: 'usr_1' });
    expect(odd.workerStorage.deletePrefix).not.toHaveBeenCalled();
  });
});
